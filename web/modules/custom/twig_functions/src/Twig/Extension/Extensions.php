<?php

declare(strict_types=1);

namespace Drupal\twig_functions\Twig\Extension;

use Twig\Extension\AbstractExtension;
use Twig\TwigFunction;

/**
 * Custom Twig extensions.
 */
class Extensions extends AbstractExtension {

  /**
   * {@inheritdoc}
   */
  public function getFunctions(): array {
    return [
      new TwigFunction('plural', [$this, 'getInclinationByNumber']),
    ];
  }

  /**
   * Returns the correct declension form for a number.
   *
   * Usage in Twig:
   *   {{ plural(years, ['год', 'года', 'лет']) }}
   *
   * @param mixed $number
   *   The number. Numeric strings, floats, null and booleans are accepted
   *   and normalized — same tolerance as the original implementation.
   * @param array $titles
   *   Three word forms: for 1, for 2-4, for 5-9 and 0 (год, года, лет).
   *
   * @return string
   *   The matching form, or an empty string for invalid input.
   */
  public function getInclinationByNumber(mixed $number, array $titles): string {
    // Нормализация входа: «5» → 5, 2.9 → 2, null → 0, true → 1.
    // Оригинал терпел всё это — сохраняем толерантность, а TypeError
    // получаем только для действительно бессмысленного входа.
    $number = (int) $number;

    // Нужны ровно три формы: для 1, для 2-4, для 5-9 и 0.
    if (count($titles) < 3) {
      return '';
    }

    // Отрицательные числа склоняются по последним цифрам модуля.
    $n = abs($number) % 100;

    // 5-19: «лет».
    if ($n > 4 && $n < 20) {
      return (string) $titles[2];
    }

    // Индексы форм по последней цифре: 1 → 0, 2-4 → 1, остальное → 2.
    $cases = [2, 0, 1, 1, 1, 2];

    return (string) $titles[$cases[min($n % 10, 5)]];
  }
}
