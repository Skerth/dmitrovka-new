<?php

/**
 * @file
 * Custom token hooks: node teaser output and mri_settings tokens.
 */

declare(strict_types=1);

use Drupal\Core\Render\BubbleableMetadata;
use Drupal\Core\Extension\ThemeSettingsProvider;
use Drupal\node\NodeInterface;

/**
 * Implements hook_token_info().
 */
function custom_tokens_token_info(): array {
  $types = [
    'node_output' => [
      'name' => t('Node output'),
      'description' => t('Outputs the node content by ID.'),
    ],
    'mri_settings' => [
      'name' => t('MRI settings'),
      'description' => t('Values from the theme settings. Usage: [mri_settings:license], [mri_settings:contacts:email], [mri_settings:address:addressLocality].'),
    ],
  ];

  return [
    'types' => $types,
    'tokens' => [
      'node_output' => [
        'teaser' => [
          'name' => t('Teaser'),
          'description' => t('Renders the node teaser view. Usage: [node_output:teaser:NID].'),
          'dynamic' => TRUE,
        ],
      ],
      // Дочерние токены не перечисляем: любой путь внутри массива
      // настроек разрешается динамически в custom_tokens_tokens().
      'mri_settings' => [],
    ],
  ];
}

/**
 * Implements hook_tokens().
 */
function custom_tokens_tokens(string $type, array $tokens, array $data, array $options, BubbleableMetadata $bubbleable_metadata): array {
  $replacements = [];

  if ($type === 'node_output') {
    // [node_output:teaser:NID].
    foreach (\Drupal::token()->findWithPrefix($tokens, 'teaser') as $nid => $original) {
      if (!ctype_digit((string) $nid)) {
        continue;
      }

      $node = \Drupal::entityTypeManager()->getStorage('node')->load($nid);
      if (!$node instanceof NodeInterface || !$node->access('view')) {
        continue;
      }

      // Зависимость — на сущность, а не на отрендеренный markup:
      // иначе токен не сбросится при изменении ноды.
      $bubbleable_metadata->addCacheableDependency($node);
      // Доступ зависит от прав пользователя — учитываем это в кэше.
      $bubbleable_metadata->addCacheContexts(['user.permissions']);

      $build = \Drupal::entityTypeManager()
        ->getViewBuilder('node')
        ->view($node, 'teaser');
      $replacements[$original] = \Drupal::service('renderer')->renderInIsolation($build);
    }
  }

  if ($type === 'mri_settings') {
    $theme = \Drupal::service('theme.manager')->getActiveTheme()->getName();
    $settings = \Drupal::service(ThemeSettingsProvider::class)
        ->getSetting('mri_settings', $theme) ?? [];

    // Настройки лежат в конфиге темы (mri.settings, ключ mri_settings).
    $bubbleable_metadata->addCacheableDependency(\Drupal::config($theme . '.settings'));

    foreach ($tokens as $path => $original) {
      $value = mri_settings_token_resolve($settings, $path);
      if ($value !== NULL) {
        $replacements[$original] = $value;
      }
    }
  }

  return $replacements;
}

/**
 * Resolves a colon-separated path in mri_settings, e.g. "contacts:email".
 *
 * Unresolvable paths return NULL, leaving the token intact in the text.
 */
function mri_settings_token_resolve(array $settings, string $path): ?string {
  // Защита от обхода фильтров формата: срезаем прямые запросы к сырым
  // полям text_format (":value", ":format").
  $path = preg_replace('/:(value|format)$/', '', $path);

  $value = $settings;
  foreach (explode(':', $path) as $part) {
    if (!is_array($value) || !array_key_exists($part, $value)) {
      return NULL;
    }
    $value = $value[$part];
  }

  if (is_array($value)) {
    // Значение из text_format: рендерим с учётом фильтров формата.
    if (isset($value['value'], $value['format'])) {
      $build = [
        '#type' => 'processed_text',
        '#text' => (string) $value['value'],
        '#format' => (string) $value['format'],
      ];
      return (string) \Drupal::service('renderer')->renderInIsolation($build);
    }
    // Промежуточная группа — строкового представления нет.
    return NULL;
  }

  return ($value === NULL || $value === '') ? NULL : (string) $value;
}
