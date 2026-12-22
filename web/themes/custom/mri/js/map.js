/**
 * map.js — карта центров МРТ (Яндекс.Карты API 2.1), ванильный JS.
 *
 * Скрипт Яндекс.Карт подгружается лениво: когда нижний край видимой области
 * подходит к блоку карты ближе 200px (и сразу при загрузке, если карта уже
 * в зоне видимости). API-ключ приходит из настроек темы
 * (settings.mri.apikeyYaMap); без ключа скрипт не загружается вовсе.
 *
 * Что делает после загрузки:
 * - создаёт карту #map_canvas (центр и зум переопределяются атрибутами
 *   data-center и data-zoom);
 * - ставит метрики всех центров из settings.mri.allMapObjects с балунами;
 * - строит список филиалов .branches__list внутри .branches и связывает
 *   его с метками: клик по метке активирует пункт списка, клик по пункту
 *   центрует карту.
 *
 * Содержимое балунов собирается через DOM API: данные приходят из админских
 * форм, и спецсимволы в них не ломают разметку балуна и не открывают путь
 * к XSS. Ссылки на сайт и e-mail создаются только для значений с
 * протоколами http(s)/mailto — остальные значения уходят обычным текстом.
 */
;(function (settings) {
  'use strict';

  let allMapObjects = null;

  try {
    allMapObjects = JSON.parse(settings.mri.allMapObjects);
  } catch (e) {
    console.warn('mri: не удалось прочитать allMapObjects', e);
  }

  // Метки и карта нужны колбэку setBranchActive,
  // но не наружу — поэтому тут, а не в глобальной области
  const placemarks = [];

  // Это карта, а не ветки — в оригинале имя branches сбивало с толку
  let ymap = null;

  /**
   * Проверяет, что значение можно использовать как href:
   * допустимы только http(s) и mailto, остальные протоколы
   * (включая javascript:) отклоняются.
   * @param {String} value проверяемое значение.
   * @return {String|null} безопасное значение href или null.
   */
  const safeHref = (value) => {
    return /^(https?:|mailto:)/i.test(value) ? value : null;
  };

  /**
   * Собирает содержимое балуна метки из данных центра через DOM API.
   * @param {Object} item элемент allMapObjects.
   * @return {String} HTML для balloonContentBody.
   */
  const buildBalloonBody = (item) => {
    const container = document.createElement('div');
    const p = document.createElement('p');

    const addressLabel = document.createElement('b');
    addressLabel.textContent = 'Адрес центра: ';
    p.append(addressLabel, item.address);

    p.append(document.createElement('br'), document.createElement('br'));

    const phonesLabel = document.createElement('b');
    phonesLabel.textContent = (item.phones.length > 1 ? 'Телефоны' : 'Телефон') + ': ';
    p.append(phonesLabel, item.phones.join(', '));

    if (item.email.length) {
      p.append(document.createElement('br'));
      p.append(document.createTextNode('E-mail: '));

      const emailHref = safeHref('mailto:' + item.email);
      if (emailHref) {
        const emailLink = document.createElement('a');
        emailLink.href = emailHref;
        emailLink.textContent = item.email;
        p.append(emailLink);
      } else {
        p.append(item.email);
      }
    }

    if (item.site !== undefined) {
      p.append(document.createElement('br'));
      p.append(document.createTextNode('Сайт: '));

      const siteHref = safeHref(item.site);
      if (siteHref) {
        const siteLink = document.createElement('a');
        siteLink.href = siteHref;
        siteLink.textContent = item.site;
        p.append(siteLink);
      } else {
        p.append(item.site);
      }
    }

    container.append(p);

    return container.innerHTML;
  };

  /**
   * Активирует филиал в списке и центрует карту на его координатах.
   * @param {Number} i индекс центра в allMapObjects.
   */
  const setBranchActive = (i) => {
    const item = allMapObjects[i];

    document.querySelectorAll('.branches__item').forEach((el) => {
      el.classList.toggle('branches__item--active', Number(el.dataset.addressNum) === i);
    });

    document.querySelector('.map__shown-item').textContent = item.type + '. ' + item.address;

    ymap.setCenter(item.coords);
  };

  /**
   * Глобальная функция создания карты: вызывается Яндекс.Картами
   * через параметр onload= URL скрипта, глобальной быть обязана.
   */
  window.getYaMap = function () {
    const canvas = document.getElementById('map_canvas');

    if (!canvas || !Array.isArray(allMapObjects)) {
      return;
    }

    let center = allMapObjects.length ? allMapObjects[0].coords : null;

    if (!center) {
      return;
    }

    let zoom = 14;

    const dataZoom = parseInt(canvas.getAttribute('data-zoom'), 10);
    if (!Number.isNaN(dataZoom)) {
      zoom = dataZoom;
    }

    const dataCenter = canvas.getAttribute('data-center');
    if (dataCenter) {
      center = dataCenter.split(',').map((part) => part.trim());
    }

    ymap = new ymaps.Map('map_canvas', {
      center: center,
      zoom: zoom,
      controls: ['fullscreenControl', 'geolocationControl', 'trafficControl',
        'typeSelector', 'zoomControl', 'routeButtonControl'],
      suppressMapOpenBlock: true,
      suppressObsoleteBrowserNotifier: true,
    });

    allMapObjects.forEach((item, i) => {
      // Имя в заголовке балуна: ссылкой на сайт, если сайт есть
      let balloonHeader = item.name;

      if (item.site !== undefined && /^(https?:)/i.test(item.site)) {
        const headerLink = document.createElement('a');
        headerLink.href = item.site;
        headerLink.textContent = item.name;
        balloonHeader = headerLink.outerHTML;
      }

      placemarks[i] = new ymaps.Placemark(item.coords, {
        balloonContentHeader: balloonHeader,
        balloonContentBody: buildBalloonBody(item),
        hintContent: item.name,
      }, {
        preset: 'islands#blueMedicalIcon',
      });

      placemarks[i].events.add('click', () => setBranchActive(i));

      ymap.geoObjects.add(placemarks[i]);
    });

    // Список филиалов внутри блока branches, рядом с кнопкой-тогглом
    const list = document.createElement('ul');
    list.className = 'branches__list';

    allMapObjects.forEach((item, i) => {
      const li = document.createElement('li');
      li.className = 'branches__item';
      li.textContent = item.type + '. ' + item.address;
      li.dataset.addressNum = i;
      list.append(li);
    });

    const branchesBlock = document.querySelector('.branches');

    if (!branchesBlock) {
      return;
    }

    branchesBlock.append(list);

    const toggle = branchesBlock.querySelector('.branches__toggle');

    // Показать/скрыть список при клике на кнопку
    if (toggle) {
      toggle.addEventListener('click', () => {
        branchesBlock.classList.toggle('branches--show');
      });
    }

    // Один делегированный обработчик вместо прежнего глобального mouseup
    document.addEventListener('click', (e) => {
      // Клик по пункту списка: выбор филиала
      const item = e.target.closest('.branches__item');
      if (item) {
        setBranchActive(Number(item.dataset.addressNum));

        setTimeout(() => {
          branchesBlock.classList.remove('branches--show');
        }, 150);

        return;
      }

      // Скрывает список, если клик был вне его и не по кнопке
      const insideList = e.target.closest('.branches__list');
      const onToggle = e.target.closest('.branches__toggle');

      if (!insideList && !onToggle) {
        branchesBlock.classList.remove('branches--show');
      }
    });
  };

  const init = () => {
    const canvas = document.getElementById('map_canvas');

    // Без ключа в настройках темы запрос к API заведомо бесполезен —
    // не грузим скрипт вовсе
    if (!canvas || !allMapObjects || !settings.mri.apikeyYaMap) {
      return;
    }

    const loadMapScript = () => {
      const script = document.createElement('script');
      script.src = 'https://api-maps.yandex.ru/2.1/?lang=ru_RU&apikey='
        + encodeURIComponent(settings.mri.apikeyYaMap)
        + '&load=package.standard&onload=getYaMap';

      document.body.append(script);
    };

    /**
     * Грузит скрипт карт, как только блок карты попадает в зону видимости
     * (с запасом 200px снизу). Срабатывает и сразу, если карта уже видна,
     * и после восстановления скролла браузером — без ручных проверок.
     */
    const observer = new IntersectionObserver((entries, obs) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        obs.disconnect();
        loadMapScript();
      }
    }, {
      // Расширяет зону видимости на 200px вниз: карта подгрузится,
      // когда до неё останется 200px прокрутки
      rootMargin: '0px 0px 200px 0px',
    });

    observer.observe(canvas);
  };

  // Если скрипт подключён с defer или в футере, DOMContentLoaded
  // к моменту исполнения уже мог пройти — проверяем readyState
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
}(drupalSettings));
