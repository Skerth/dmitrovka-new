/**
 * @file
 * Общая клиентская логика сайта.
 *
 * Содержимое:
 * - работа с sessionStorage: безопасные обёртки set/getSessionStorage;
 * - модальные окна: открытие webform-форм через Drupal Ajax (openDialogAjax
 *   по data-dialog-url/data-dialog-options), дефолтные БЭМ-классы диалога,
 *   закрытие кликом по оверлею (свой диалог — свой оверлей) и по Esc
 *   (только самая верхняя модалка);
 * - квиз: автозапуск формы /form/quiz-timer по таймеру 40 секунд,
 *   прогресс хранится в sessionStorage и не сбрасывается между страницами;
 * - мобильное меню: тоггл .mobile-menu--wrap и блокировки скролла (body._oh);
 * - FAQ: раскрытие ответов слайдом;
 * - блок «Оборудование»: переключение активной вкладки/инфо-панели;
 * - оглавление статьи: генерируется из заголовков h2/h3 в node--type-blog;
 * - подстановка текущего месяца в элементы .month, .month-js
 *   (порядок массива MONTHS сдвинут на месяц вперёд — см. комментарий в коде);
 * - «догоняющий» блок обратной связи: позиция по нижнему краю окна только
 *   на настоящем десктопе (matchMedia: ширина 768px + hover + pointer),
 *   с учётом высоты cookie-баннера;
 * - кнопка «Наверх»: видимость после 300px прокрутки, плавный подъём.
 *
 * Файл исполняется один раз на загрузку страницы: скролл-обработчики и
 * клик-хендлеры навешиваются напрямую, без behaviors и once.
 */
(function (Drupal) {
  'use strict';

  const URL_LOCATION = document.location.origin
    + document.location.pathname
    + document.location.search;

  // Дефолтные БЭМ-классы для всех диалогов проекта.
  // Ключи — хуки jQuery UI, значения — наши классы (добавляются поверх ui-*).
  // Оверлей в classes не входит: jQuery UI не поддерживает ui-widget-overlay
  // в этой опции — класс на него вешается в dialog:aftercreate (см. ниже).
  const DIALOG_CLASSES = {
    'ui-dialog': 'mri-modal',
    'ui-dialog-titlebar': 'mri-modal__header',
    'ui-dialog-title': 'mri-modal__title',
    'ui-dialog-titlebar-close': 'mri-modal__close',
    'ui-dialog-content': 'mri-modal__content',
    'ui-dialog-buttonpane': 'mri-modal__footer',
    'ui-dialog-buttonset': 'mri-modal__actions',
  };

  /**
   * Проверяет, что ключ пригоден для работы с хранилищем: это непустая строка.
   * @param {String} key ключ записи.
   * @return {Boolean} true — ключ валиден, false — нет.
   */
  function isValidKey(key) {
    return typeof key === 'string' && key.length > 0;
  }

  /**
   * Сохраняет пару key-value в sessionStorage браузера.
   *
   * @param {String} key ключ записи.
   * @param {String} value значение, которое необходимо сохранить.
   * @return {Boolean} true — значение сохранено, false — сохранить не удалось.
   */
  function setSessionStorage(key, value) {
    if (!isValidKey(key)) {
      return false;
    }

    try {
      sessionStorage.setItem(key, String(value));
      return true;
    } catch (e) {
      console.warn('mri: не удалось записать в sessionStorage', e);
      return false;
    }
  }

  /**
   * Извлекает значение из sessionStorage по ключу.
   *
   * @param {String} key ключ, по которому необходимо найти значение.
   * @return {String|null} сохранённое значение или null, если записи нет.
   */
  function getSessionStorage(key) {
    if (!isValidKey(key)) {
      return null;
    }

    try {
      return sessionStorage.getItem(key);
    } catch (e) {
      console.warn('mri: не удалось прочитать sessionStorage', e);
      return null;
    }
  }

  /**
   * Переводит кнопку в состояние загрузки или возвращает в обычное.
   * @param {HTMLElement} btn кнопка с data-dialog-url, состояние которой меняется.
   * @param {boolean} state true — включить throbber (is-loading + aria-disabled),
   * false — снять его и сбросить таймер страховки.
   */
  function setBtnLoading(btn, state) {
    if (!btn) return;
    btn.classList.toggle('is-loading', state);

    if (state) {
      btn.setAttribute('aria-disabled', 'true');
    } else {
      btn.removeAttribute('aria-disabled');
      clearTimeout(btn._mriThrobberTimer);
    }
  }

  /**
   * Снимает throbber с кнопки (или кнопок), находящихся в состоянии загрузки.
   * Вызывается в момент создания диалога (dialog:beforecreate),
   * при ошибке ajax-запроса (Drupal.Ajax.prototype.error) и по таймауту страховки (10 сек).
   * @param {HTMLElement} [btn] конкретная кнопка; если не передана —
   * сбрасываются все кнопки с классом is-loading.
   */
  function clearLoading(btn) {
    const buttons = btn
      ? [btn]
      : document.querySelectorAll('[data-dialog-url^="/form/"].is-loading');

    buttons.forEach(function (b) {
      setBtnLoading(b, false);
    });
  }

  /**
   * Открывает модальное окно с Ajax-содержимым.
   * @param {HTMLElement|string} elem элемент с data-dialog-url/data-dialog-options или строка URL.
   * @param {Object} [dialogOptions] опции диалога (если URL передан строкой).
   */
  function openDialogAjax(elem, dialogOptions) {
    const href = typeof elem === 'string' ? elem : elem.dataset.dialogUrl;
    let opts = typeof elem === 'string' ? dialogOptions : elem.dataset.dialogOptions;

    if (!href) {
      return;
    }

    if (typeof opts === 'string') {
      try {
        opts = JSON.parse(opts);
      } catch (e) {
        console.warn('mri: некорректный JSON в data-dialog-options', e);
        opts = null;
      }
    }

    const userOpts = (opts && typeof opts === 'object') ? opts : {};
    // classes — вложенный объект, распаковываем отдельно, чтобы не затереть дефолты
    const { classes: userClasses, ...restOpts } = userOpts;

    // Разделитель зависит от наличия query string в href,
    // а URL_LOCATION кодируется, чтобы вложенные ? и & не сломали query
    const separator = href.includes('?') ? '&' : '?';

    const options = {
      url: `${href}${separator}page=${encodeURIComponent(URL_LOCATION)}`,
      dialogType: 'modal',
      dialog: {
        width: '560px',
        autoResize: true,
        closeText: 'Закрыть',
        drupalAutoButtons: false,
        ...restOpts,
        classes: {
          ...DIALOG_CLASSES,
          ...(userClasses || {}),
        },
      },
    };

    // Троббер на текущую кликнутую кнопку
    if (elem instanceof HTMLElement) {
      setBtnLoading(elem, true);
      elem._mriThrobberTimer = setTimeout(clearLoading, 10000);
    }

    Drupal.ajax(options).execute();
  }

  /** Видим ли диалог (jQuery UI прячет закрытые через display: none). */
  function isVisible(contentEl) {
    const wrapper = contentEl.closest('.ui-dialog');
    if (!wrapper) return false;
    return getComputedStyle(wrapper).display !== 'none';
  }

  /** z-index обёртки диалога (jQuery UI ставит его инлайном). */
  function zIndexOf(contentEl) {
    const wrapper = contentEl.closest('.ui-dialog');
    const z = wrapper ? parseInt(wrapper.style.zIndex, 10) : 0;
    return Number.isNaN(z) ? 0 : z;
  }

  // Реестр открытых диалогов. Послеcreate диспатчится на content-элементе
  // и всплывает до window: e.dialog — объект, который вернул Drupal.dialog().
  // Карты заполняются в момент создания и не требуют чистки: ключи слабые,
  // удалённые из DOM оверлеи и диалоги подчищаются сборщиком.
  const overlayMap = new WeakMap(); // оверлей -> его диалог
  const contentMap = new WeakMap(); // content-элемент -> его диалог

  function onReady(fn) {
    if (document.readyState !== 'loading') {
      fn();
    } else {
      document.addEventListener('DOMContentLoaded', fn);
    }
  }

  onReady(function () {
    // Открытие квиза по таймеру
    let intervalModalQuiz = null;

    const stored = getSessionStorage('timersec_quiz');
    let timerSecQuiz = stored === null ? 1 : Number(stored);

    if (timerSecQuiz > 0) {
      intervalModalQuiz = setInterval(() => {
        setSessionStorage('timersec_quiz', timerSecQuiz++);

        if (timerSecQuiz >= 41) {
          clearInterval(intervalModalQuiz);
          intervalModalQuiz = null;

          openDialogAjax('/form/quiz-timer', {
            width: '1000px',
            title: 'Какое исследование МРТ вам выбрать?',
            classes: {
              'ui-dialog': 'mri-modal mri-modal--quiz', // модификатор поверх базового блока
            },
          });

          setSessionStorage('timersec_quiz', 0);
        }
      }, 1000);
    }

    // Делегированный клик вместо $body.on('click', '[data-dialog-url^="/form/"]', ...).
    // closest() от e.target покрывает клики и по самому элементу,
    // и по вложенным в него узлам (svg, use, span) — как делегирование jQuery.
    document.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-dialog-url^="/form/"]');
      if (!btn) {
        return;
      }

      e.preventDefault();

      // повторный запуск с клавиатуры блокируем в JS,
      // т.к. pointer-events: none отсекает только мышь
      if (btn.classList.contains('is-loading')) {
        return;
      }

      // Останавливаем таймер квиза, если он ещё тикает
      if (intervalModalQuiz) {
        clearInterval(intervalModalQuiz);
        intervalModalQuiz = null;
      }

      setSessionStorage('timersec_quiz', 0);

      openDialogAjax(btn);
    });

    // ВАЖНО: начиная с Drupal 10.3 события диалогов — нативные DOM-события
    // (CustomEvent), jQuery-триггеры удалены. Событие кидается ядром
    // (dialog.ajax.js) перед созданием окна — снимаем throbber ровно
    // в момент появления модалки. clearLoading находит только кнопки
    // с is-loading, т.е. текущую загружающуюся, а не все кнопки подряд.
    window.addEventListener('dialog:beforecreate', () => clearLoading());

    // ВАЖНО: начиная с Drupal 10.3 события диалогов — нативные DOM-события,
    // jQuery-подписки устарели (удалятся в Drupal 12). Событие кидается
    // после инициализации виджета, когда оверлей уже создан. Вешаем на него
    // БЭМ-класс (jQuery UI не даёт сделать это через опцию classes) и
    // заполняем реестр: каждый оверлей знает свой диалог, каждый content —
    // свой. Это надёжнее DOM-соседства: jQuery UI аппендит оверлей в конец
    // body, и при переоткрытии соседом может оказаться чужой диалог.
    window.addEventListener('dialog:aftercreate', (e) => {
      const dialog = e.dialog;
      if (!dialog) return;

      // Берем только оверлеи без нашего класса — не заденем оверлеи
      // ранее открытых диалогов (закрытие удаляет оверлей, повторное
      // открытие создаёт новый: класс не накапливается).
      document.querySelectorAll('.ui-widget-overlay:not(.mri-modal__overlay)').forEach((overlay) => {
        overlay.classList.add('mri-modal__overlay');
        overlayMap.set(overlay, dialog);
      });

      if (e.target instanceof Element) {
        contentMap.set(e.target, dialog);
      }
    });

    // Закрытие кликом по оверлею: строго диалог-владелец этого оверлея.
    // При двух открытых диалогах (квиз поверх формы) закрывается только свой.
    document.addEventListener('click', (event) => {
      const overlay = event.target.closest('.ui-widget-overlay');
      if (!overlay) return;

      const dialog = overlayMap.get(overlay);
      if (dialog && typeof dialog.close === 'function') {
        dialog.close();
      }
    });

    // Esc: закрываем только самую верхнюю модалку.
    // Встроенный closeOnEscape jQuery UI при фокусе внутри диалога закроет
    // тот же верхний — повторный close() на закрывающемся диалоге безопасен.
    // Разница проявляется, когда фокус ушёл на body/оверлей: встроенный
    // механизм молчит, а наш закрывает верхнюю.
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;

      const topmost = Array.from(document.querySelectorAll('.ui-dialog-content'))
        .filter(isVisible)
        .sort((a, b) => zIndexOf(b) - zIndexOf(a))[0];

      if (!topmost) return;

      const dialog = contentMap.get(topmost);
      if (dialog && typeof dialog.close === 'function') {
        dialog.close();
      }
    });
  });

  // Замена $(document).on('ajaxError', ...). Ядро по-прежнему дергает
  // jQuery внутри Drupal.Ajax.prototype.error, но нам jQuery не нужен:
  // перехватываем сам метод ошибки до его срабатывания. Обёртка прозрачна —
  // оригинальная логика ядра (сообщение, console) выполняется дальше.
  // Требование: файл подключён с зависимостью core/drupal.ajax в libraries.yml.
  if (Drupal.Ajax && Drupal.Ajax.prototype) {
    const originalAjaxError = Drupal.Ajax.prototype.error;
    Drupal.Ajax.prototype.error = function (...args) {
      clearLoading();
      return originalAjaxError.apply(this, args);
    };
  }

  /**
   * Одноразовый патч Drupal.Ajax: для webform-форм в модальном окне
   * добавляет к Ajax-URL параметр is_modal=1, чтобы бэкенд отличал
   * сабмит в модалке от обычной отправки формы. Ядро при сборке action
   * вычищает служебный _wrapper_format, поэтому без патча POST-сабмит
   * отрисовал бы форму базовым шаблоном внутри той же модалки.
   * Обёртка ставится ровно один раз — повторный вызов кода безопасен.
   */
  if (typeof Drupal !== 'undefined' && typeof Drupal.Ajax !== 'undefined' && typeof Drupal.Ajax.prototype.beforeSubmitOriginal === 'undefined') {
    Drupal.Ajax.prototype.beforeSubmitOriginal = Drupal.Ajax.prototype.beforeSubmit;

    Drupal.Ajax.prototype.beforeSubmit = function (form_values, element_settings, options) {
      // element — обычный DOM-узел (this.$form — jQuery-обёртка над ним же).
      // closest() вернёт обёртку диалога (.ui-dialog), если кнопка в модалке,
      // и null на обычных страницах. Проверка на null обязательна.
      if (this.element && this.element.closest('.ui-dialog')) {
        options.url += (options.url.includes('?') ? '&' : '?') + 'is_modal=1';
      }

      // Обязательно прокидываем все аргументы оригиналу.
      return this.beforeSubmitOriginal(form_values, element_settings, options);
    };
  }
})(Drupal);
