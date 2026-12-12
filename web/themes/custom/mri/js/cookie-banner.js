/**
 * @file
 * cookie-banner.js — ванильная замена js/eu_cookie_compliance.min.js
 * модуля eu_cookie_compliance 8.x-1.29 для сценария opt-in без категорий,
 * без вкладки настроек, без withdraw- и «спасибо»-баннеров.
 *
 * Имена Drupal.eu_cookie_compliance и событий eu_cookie_compliance.* —
 * публичный API модуля, не переименовываются.
 *
 * Позиционированием и анимацией JS не управляет вовсе: скрипт только
 * переключает класс --open (показан/скрыт), геометрию видимого и скрытого
 * состояний задаёт CSS (translateY, переменная --eucc-popup-delay).
 *
 * Статусы: null — не решено, показать баннер; 0 — отказ; 2 — согласие.
 */

(function (Drupal, drupalSettings) {
  'use strict';

  if (typeof drupalSettings === 'undefined' || typeof drupalSettings.eu_cookie_compliance === 'undefined') {
    return;
  }

  var s = drupalSettings.eu_cookie_compliance;

  var cookieValueDisagreed = (typeof s.cookie_value_disagreed === 'undefined' || s.cookie_value_disagreed === '') ? '0' : s.cookie_value_disagreed;
  var cookieValueAgreed = (typeof s.cookie_value_agreed === 'undefined' || s.cookie_value_agreed === '') ? '2' : s.cookie_value_agreed;

  // Внутреннее состояние.
  var _euccCurrentStatus = null;
  var euCookieComplianceHasLoadedScripts = false;
  var clickConfirmHandler = null;
  var scrollHandler = null;

  // --- Вспомогательные -----------------------------------------------------

  function qs(sel, root) { return (root || document).querySelector(sel); }
  function qsa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  var BANNER_SEL = '.cookie-banner';

  function parseIntSafe(v) {
    var n = parseInt(v, 10);
    return isNaN(n) ? 0 : n;
  }

  // Длительность анимации отдаём CSS через переменную — сам JS ничего не анимирует.
  function applyPopupDelay() {
    var delay = (parseIntSafe(s.popup_delay) || 0) + 'ms';
    document.body.style.setProperty('--eucc-popup-delay', delay);
  }

  function triggerEvent(el, name) {
    if (el) el.dispatchEvent(new CustomEvent(name, { bubbles: true }));
  }

  function setAria(open) {
    document.body.classList[open ? 'add' : 'remove']('cookie-banner--open');
    qsa(BANNER_SEL).forEach(function (banner) {
      banner.setAttribute('aria-hidden', open ? 'false' : 'true');
      qsa('a, button, input', banner).forEach(function (el) {
        el.setAttribute('tabindex', open ? '0' : '-1');
      });
    });
  }

  // --- Куки ----------------------------------------------------------------

  function setCookie(name, value, settings) {
    settings = settings || {};
    var expires = '';
    if (settings.expires !== undefined) {
      var d = (settings.expires instanceof Date) ? settings.expires
        : new Date(Date.now() + settings.expires * 24 * 60 * 60 * 1000);
      expires = '; expires=' + d.toUTCString();
    }
    var path = (settings.path === undefined) ? '/' : settings.path;
    var domain = (settings.domain !== undefined) ? '; domain=' + settings.domain : '';
    // FIX #1: '0' — валидное значение (отказ). Только undefined/null дают пустую куку.
    if (value === undefined || value === null) value = '';
    document.cookie = name + '=' + value + expires + '; path=' + path + domain + '; SameSite=Strict';
  }

  function getCookie(name) {
    var ca = document.cookie.split(';');
    if (name !== undefined) {
      var nameEQ = name + '=';
      for (var i = 0; i < ca.length; i++) {
        var c = ca[i];
        while (c.charAt(0) === ' ') c = c.substring(1, c.length);
        if (c.indexOf(nameEQ) === 0) return c.substring(nameEQ.length, c.length);
      }
      return null;
    }
    return ca;
  }

  function consentCookieName() {
    return (typeof s.cookie_name === 'undefined' || s.cookie_name === '') ? 'cookie-agreed' : s.cookie_name;
  }

  function consentCookiePath() {
    var path = s.domain_all_sites ? '/' : drupalSettings.path.baseUrl;
    if (path.length > 1 && path.lastIndexOf('/') === path.length - 1) {
      path = path.substring(0, path.length - 1);
    }
    return path;
  }

  function writeConsentCookie(cookieName, value) {
    var domain = s.domain ? s.domain : '';
    var settings = { path: consentCookiePath(), domain: domain };
    if (parseIntSafe(s.cookie_session)) {
      setCookie(cookieName, value, settings);
    } else {
      var date = new Date();
      date.setDate(date.getDate() + parseIntSafe(s.cookie_lifetime));
      settings.expires = date;
      setCookie(cookieName, value, settings);
    }
  }

  // --- Очередь-совместимость (Drupal.eu_cookie_compliance как функция) ------

  // Имя объекта Drupal.eu_cookie_compliance — публичный API модуля, не переименовываем.
  Drupal.eu_cookie_compliance = function () {
    (Drupal.eu_cookie_compliance.queue = Drupal.eu_cookie_compliance.queue || []).push(arguments);
  };
  Drupal.eu_cookie_compliance.a = +new Date;
  var self = Drupal.eu_cookie_compliance;

  // --- Показ баннера --------------------------------------------------------

  function containingElement() {
    return qs(s.containing_element || 'body');
  }

  self.execute = function () {
    try {
      if (!s.popup_enabled) return;
      if (!self.cookiesEnabled()) return;

      _euccCurrentStatus = self.getCurrentStatus();

      if (s.popup_eu_only === true && s.geoip_match !== true) return;

      // FIX #2: проверка версии политики — только для согласившихся.
      // У отказавшего getVersion() возвращает false, и сравнение
      // false !== cookie_policy_version всегда показывало баннер заново.
      var versionChanged = self.hasAgreed() && self.getVersion() !== s.cookie_policy_version;
      var mobile = window.matchMedia('(max-width: ' + s.mobile_breakpoint + 'px)').matches && s.use_mobile_message;

      if (_euccCurrentStatus === null || versionChanged) {
        // Согласия нет (или политика обновилась) — показываем баннер.
        self.createPopup(mobile ? s.mobile_popup_html_info : s.popup_html_info, !s.open_by_default);
        self.initPopup();
      }
    }
    catch (e) {
      console.error('eu_cookie_compliance: execute failed', e);
    }
  };

  self.initPopup = function () {
    self.attachAgreeEvents();
  };

  // FIX #9: никаких инлайновых top/bottom и замеров высоты.
  // Скрытое состояние элемента — это его базовые CSS-стили (классы --top/--bottom
  // без --open дают translateY за край экрана). Чтобы CSS-переход сыграл при
  // открытии, класс --open добавляем не в том же кадре, а после forced reflow:
  // это единственная «механика» JS, геометрию она не трогает.
  self.createPopup = function (html, closed) {
    var popup = document.createElement('div');
    popup.innerHTML = html;
    popup.setAttribute('id', 'sliding-popup');
    popup.setAttribute('role', 'alertdialog');
    popup.setAttribute('aria-describedby', 'popup-text');
    popup.setAttribute('aria-label', Drupal.t('Cookie compliance banner'));
    if (!s.popup_use_bare_css && !s.popup_use_olivero_css) {
      popup.style.height = s.popup_height;
      popup.style.width = s.popup_width;
    }
    if (s.popup_position) {
      containingElement().insertBefore(popup, containingElement().firstChild);
      popup.classList.add('cookie-banner-wrap', 'cookie-banner-wrap--top');
    } else {
      if (s.better_support_for_screen_readers) {
        containingElement().insertBefore(popup, containingElement().firstChild);
      } else {
        containingElement().appendChild(popup);
      }
      popup.classList.add('cookie-banner-wrap', 'cookie-banner-wrap--bottom');
    }
    if (closed !== true) {
      // Фиксируем стартовое (скрытое) состояние, чтобы переход в --open сыграл.
      void popup.offsetHeight;
      popup.classList.add('cookie-banner-wrap--open');
      triggerEvent(popup, 'eu_cookie_compliance_popup_open');
    }
    setAria(closed !== true);
  };

  // --- Обработчики кнопок ---------------------------------------------------

  function bindOnce(sel, handler, root) {
    qsa(sel, root).forEach(function (el) {
      if (!el.dataset.euccBound) {
        el.dataset.euccBound = '1';
        el.addEventListener('click', handler);
      }
    });
  }

  self.attachAgreeEvents = function () {
    bindOnce('.cookie-banner__btn--agree', self.acceptAction);
    bindOnce('.cookie-banner__btn--decline', self.declineAction);
    bindOnce('.cookie-banner__btn--more', self.moreInfoAction);

    // FIX #5: гварды от повторного вешания обработчиков.
    if (s.popup_clicking_confirmation && !clickConfirmHandler) {
      clickConfirmHandler = function (e) {
        if (e.target.closest('.cookie-banner__content')) return;
        self.acceptAction();
      };
      qsa('a, input[type=submit], button[type=submit]').forEach(function (el) {
        el.addEventListener('click', clickConfirmHandler);
      });
    }

    if (s.popup_scrolling_confirmation && !scrollHandler) {
      var alreadyScrolled = false;
      scrollHandler = function () {
        if (alreadyScrolled) {
          self.acceptAction();
          window.removeEventListener('scroll', scrollHandler);
          scrollHandler = null;
        } else {
          alreadyScrolled = true;
        }
      };
      window.addEventListener('scroll', scrollHandler);
    }
  };

  self.acceptAction = function () {
    if (!euCookieComplianceHasLoadedScripts && typeof euCookieComplianceLoadScripts === 'function') {
      euCookieComplianceLoadScripts();
    }

    self.changeStatus(cookieValueAgreed);
  };

  self.declineAction = function () {
    if (parseIntSafe(s.set_cookie_session_zero_on_disagree)) {
      s.cookie_session = 1;
    }
    self.setStatus(cookieValueDisagreed);
    var popup = qs('#sliding-popup');
    if (!popup) return;
    // FIX #9: прячем классом — CSS сам увезёт баннер за край экрана.
    popup.classList.remove('cookie-banner-wrap--open');
    setTimeout(function () { popup.remove(); }, parseIntSafe(s.popup_delay) + 50);
    triggerEvent(popup, 'eu_cookie_compliance_popup_close');
    setAria(false);
  };

  self.moreInfoAction = function () {
    if (s.popup_link_new_window) {
      window.open(s.popup_link);
    } else {
      window.location.href = s.popup_link;
    }
  };

  // --- Чтение/сохранение статуса -------------------------------------------

  self.getCookieStatus = function () {
    var currentStatus = getCookie(consentCookieName());
    // FIX #3: пустое значение (наследие бага FIX #1) трактуем как «не решено» —
    // таким пользователям баннер покажется один раз, и они зафиксируют выбор.
    if (typeof currentStatus === 'undefined' || currentStatus === '' || currentStatus === 'null') {
      currentStatus = null;
    }
    return currentStatus;
  };

  self.getCurrentStatus = function () {
    self.handleEvent('preStatusLoad', new Observer());
    _euccCurrentStatus = self.getCookieStatus();
    self.handleEvent('postStatusLoad', new Observer());
    return _euccCurrentStatus;
  };

  self.changeStatus = function (value) {
    var reloadPage = s.reload_page;
    // FIX #6: статусы — строки ('0'/'2'); сравнение с parseInt(value, 10)
    // всегда было ложным и ранний выход не срабатывал.
    if (_euccCurrentStatus === value) return;

    var popup = qs('#sliding-popup');

    if (popup) {
      // FIX #9: прячем классом, удаляем после отыгрыша CSS-перехода.
      popup.classList.remove('cookie-banner-wrap--open');
      setTimeout(function () { popup.remove(); }, parseIntSafe(s.popup_delay) + 50);
      triggerEvent(popup, 'eu_cookie_compliance_popup_close');
      setAria(false);
    }

    if (reloadPage) {
      var list = s.reload_routes_list || [];
      if (list.length !== 0) {
        var currentPath = drupalSettings.path.currentPath;
        var match = false;
        for (var n = 0; !match && n < list.length; n++) {
          match = currentPath.match(new RegExp(list[n], 'g')) !== null;
        }
        if ((match && !s.reload_options) || (!match && s.reload_options)) {
          location.reload();
        }
      } else {
        location.reload();
      }
    }

    self.setStatus(value);
  };

  self.setStatus = function (status) {
    self.handleEvent('preStatusSave', new Observer());

    writeConsentCookie(consentCookieName(), status);

    var currentStatusClass = 'cookie-banner--status-' + _euccCurrentStatus;
    var nextStatusClass = 'cookie-banner--status-' + status;
    qsa('.' + currentStatusClass).forEach(function (el) {
      el.classList.remove(currentStatusClass);
      el.classList.add(nextStatusClass);
    });

    _euccCurrentStatus = status;
    document.dispatchEvent(new CustomEvent('eu_cookie_compliance.changeStatus', { detail: [status] }));
    self.setVersion();

    if (s.store_consent && status === cookieValueAgreed) {
      var url = drupalSettings.path.baseUrl + (drupalSettings.path.pathPrefix || '') + 'eu-cookie-compliance/store_consent/banner';
      // FIX #8: логируем отказ запроса, чтобы ошибка записи согласия не пропадала молча.
      fetch(url, { method: 'POST', credentials: 'same-origin' })
        .catch(function (err) { console.error('eu_cookie_compliance: store_consent failed', err); });
    }

    self.handleEvent('postStatusSave', new Observer());
  };

  self.hasAgreed = function () {
    return _euccCurrentStatus === cookieValueAgreed;
  };

  self.showBanner = function () {
    return _euccCurrentStatus === null;
  };

  self.cookiesEnabled = function () {
    var enabled = navigator.cookieEnabled;
    if (typeof navigator.cookieEnabled === 'undefined' && !enabled) {
      var date = new Date();
      date.setDate(date.getDate() + 100);
      setCookie('testcookie', 'testcookie', { expires: date });
      enabled = getCookie('testcookie') === 'testcookie';
    }
    return enabled;
  };

  self.getVersion = function () {
    if (!self.hasAgreed()) return false;
    return getCookie((typeof s.cookie_name === 'undefined' || s.cookie_name === '') ? 'cookie-agreed-version' : s.cookie_name + '-version');
  };

  self.setVersion = function (force) {
    if (!self.hasAgreed()) return false;
    var cookieName = (typeof s.cookie_name === 'undefined' || s.cookie_name === '') ? 'cookie-agreed-version' : s.cookie_name + '-version';
    var version = (force !== undefined) ? force : s.cookie_policy_version;
    writeConsentCookie(cookieName, version);
  };

  // Загружаем скрипты, если согласие уже есть.
  function maybeLoadScripts() {
    if (self.getCookieStatus() === cookieValueAgreed) {
      if (typeof euCookieComplianceLoadScripts === 'function') {
        euCookieComplianceLoadScripts();
      }
      euCookieComplianceHasLoadedScripts = true;
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', maybeLoadScripts);
  } else {
    maybeLoadScripts();
  }

  // --- Простые наблюдатели (pre/post события очереди) -----------------------

  function Observer() { this.handlers = []; }
  Observer.prototype.subscribe = function (fn) { this.handlers.push(fn); };
  Observer.prototype.unsubscribe = function (fn) {
    this.handlers = this.handlers.filter(function (item) { return item !== fn; });
  };
  Observer.prototype.fire = function (o, thisObj) {
    var scope = thisObj || window;
    this.handlers.forEach(function (item) { item.call(scope, o); });
  };

  self.handleEvent = function (eventName, observer) {
    var queue = Drupal.eu_cookie_compliance.queue || [];
    for (var i = 0; i < queue.length; i++) {
      var item = queue[i];
      if (item && item.length && typeof item[0] === 'string' && typeof item[1] === 'function' && item[0] === eventName) {
        observer.subscribe(item[1]);
        observer.fire({ currentStatus: _euccCurrentStatus });
        observer.unsubscribe(item[1]);
      }
    }
  };

  // --- Behavior -------------------------------------------------------------

  Drupal.behaviors.euCookieCompliancePopup = {
    attach: function (context) {
      var element = containingElement();
      if (!element) return;

      if (!element.getAttribute('data-eu-cookie-compliance-once')) {
        element.setAttribute('data-eu-cookie-compliance-once', 'true');
      } else {
        return;
      }

      applyPopupDelay();

      _euccCurrentStatus = self.getCurrentStatus();

      if (s.popup_eu_only_js) {
        if (self.showBanner()) {
          var url = drupalSettings.path.baseUrl + (drupalSettings.path.pathPrefix || '') + 'eu-cookie-compliance-check';
          fetch(url, { credentials: 'same-origin' })
            .then(function (r) { return r.json(); })
            .then(function (data) {
              if (data.in_eu) {
                self.execute();
              } else {
                self.setStatus(cookieValueAgreed);
                s.geoip_match = false;
                if (!euCookieComplianceHasLoadedScripts && typeof euCookieComplianceLoadScripts === 'function') {
                  euCookieComplianceLoadScripts();
                }
              }
            })
            .catch(function (err) { console.error('eu_cookie_compliance: geoip check failed', err); });
        }
      } else if (!s.hide_the_banner) {
        self.execute();
      }

      element.classList.add('cookie-banner--status-' + self.getCurrentStatus());
    }
  };

})(Drupal, drupalSettings);
