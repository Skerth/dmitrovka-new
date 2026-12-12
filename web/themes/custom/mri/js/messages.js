/**
 * Закрытие системных сообщений.
 *
 * Обработчики вешаются через behaviors, чтобы работать и для
 * сообщений, добавленных AJAX-ом (модалки, MessageCommand).
 */
((Drupal, once) => {
  'use strict';

  Drupal.behaviors.mriMessagesDismiss = {
    attach(context) {
      once('mri-messages-dismiss', '.js-message-button-hide', context).forEach((button) => {
        button.addEventListener('click', () => {
          const message = button.closest('.messages');
          if (!message) return;

          const motionOk = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

          if (motionOk) {
            message.classList.add('messages--dismissing');
            message.addEventListener('transitionend', () => message.remove(), { once: true });
            // Страховка, если transitionend не сработает.
            setTimeout(() => message.remove(), 400);
          } else {
            message.remove();
          }
        });
      });
    },
  };
})(Drupal, once);
