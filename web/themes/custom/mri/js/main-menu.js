/**
 * @file
 * Выпадающее меню: hover и focus на десктопе, клик и клавиатура везде.
 */
(function (Drupal, once) {
  'use strict';

  Drupal.behaviors.mainMenu = {
    attach(context) {
      const items = once('main-menu', '.main-menu__item--has-sub', context);
      if (!items.length) return;

      const canHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

      // Сначала собираем пары «пункт + ссылка» — они нужны и внутри, и для закрытия соседей.
      // aria-expanded и aria-haspopup уже проставлены в шаблоне Twig.
      const pairs = [];
      items.forEach((li) => {
        const link = li.querySelector('.main-menu__link');
        if (!link) return;
        pairs.push({ li, link });
      });

      // Аккордеон: открыт максимум один пункт
      const closeAllExcept = (exceptLi) => {
        pairs.forEach(({ li, link }) => {
          if (li !== exceptLi) closeItem(li, link);
        });
      };

      pairs.forEach(({ li, link }) => {
        let closeTimeout;

        // Отложенное закрытие: закрываем, только если ни мышь, ни фокус не внутри пункта
        const scheduleClose = (delay) => {
          clearTimeout(closeTimeout);
          closeTimeout = setTimeout(() => {
            if (!li.contains(document.activeElement) && !li.matches(':hover')) {
              closeItem(li, link);
            }
          }, delay);
        };

        // --- Наведение (только устройства с мышью) ---
        if (canHover) {
          li.addEventListener('mouseenter', () => {
            clearTimeout(closeTimeout);
            closeAllExcept(li);
            openItem(li, link);
          });
          li.addEventListener('mouseleave', () => scheduleClose(150));
        }

        // --- Фокус с клавиатуры (Tab): ведём себя как при hover ---
        li.addEventListener('focusin', () => {
          clearTimeout(closeTimeout);
          closeAllExcept(li);
          openItem(li, link);
        });

        li.addEventListener('focusout', () => scheduleClose(50));

        // --- Клик: на тач первый тап открывает, повторный — идёт по ссылке ---
        link.addEventListener('click', (e) => {
          if (!canHover && !li.classList.contains('main-menu__item--open')) {
            e.preventDefault();
            closeAllExcept(li);
            openItem(li, link);
          } else if (!canHover) {
            closeItem(li, link);
          }
        });

        // --- Escape закрывает пункт из любого места внутри него и возвращает фокус на toggle-ссылку ---
        li.addEventListener('keydown', (e) => {
          if (e.key === 'Escape') {
            closeItem(li, link);
            link.focus();
          }
        });
      });

      // --- Один общий обработчик «клик мимо меню» ---
      once('main-menu-outside-click', document.documentElement).forEach(() => {
        document.addEventListener('click', (e) => {
          pairs.forEach(({ li, link }) => {
            if (!li.contains(e.target)) closeItem(li, link);
          });
        });
      });
    },
  };

  function openItem(li, link) {
    li.classList.add('main-menu__item--open');
    link.setAttribute('aria-expanded', 'true');
  }

  function closeItem(li, link) {
    li.classList.remove('main-menu__item--open');
    link.setAttribute('aria-expanded', 'false');
  }
})(Drupal, once);
