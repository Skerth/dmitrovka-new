<?php

namespace Drupal\phone_normalize;

use Drupal\Core\Form\FormStateInterface;
use libphonenumber\PhoneNumberUtil;

class TelephoneValidator {

  public static function validate(array $element, FormStateInterface $form_state, array $form): void {
    $raw_value = trim((string) ($element['#value'] ?? ''));
    if ($raw_value === '') {
      return; // Пустое поле — проверяет required на уровне вебформы
    }

    $countries = (array) ($element['#phone_normalize_countries'] ?? ['RU']);
    $default_region = reset($countries) ?: 'RU';

    try {
      $util = PhoneNumberUtil::getInstance();
      $number = $util->parse($raw_value, $default_region);
      $is_valid = $util->isValidNumber($number);

      // Если страны ограничены — номер обязан принадлежать одной из них
      if ($is_valid) {
        $is_valid = in_array($util->getRegionCodeForNumber($number), $countries, TRUE);
      }
    }
    catch (\Throwable $e) {
      $is_valid = FALSE;
    }

    if (!$is_valid) {
      $form_state->setError($element, t('Введите корректный номер телефона.'));
    }
  }
}
