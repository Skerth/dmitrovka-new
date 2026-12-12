<?php

/**
 * @file
 * Custom token hooks: node teaser output and schema info from theme settings.
 */

declare(strict_types=1);

use Drupal\Core\Render\BubbleableMetadata;
use Drupal\Core\Extension\ThemeSettingsProvider;
use Drupal\Core\Render\Markup;
use Drupal\node\NodeInterface;

// Имя старого типа токенов — опечатка от «schema». Оставлен как алиас:
// обработка работает, но каждая замена пишет deprecation в лог.
// После вычистки старых токенов из контента удалить ветку из обоих хуков.
const CUSTOM_TOKENS_LEGACY_SCHEMA_TYPE = 'shema';
const CUSTOM_TOKENS_SCHEMA_TYPE = 'schema';

/**
 * Implements hook_token_info().
 */
function custom_tokens_token_info(): array {
  $types = [
    'node_output' => [
      'name' => t('Node output'),
      'description' => t('Outputs the node content by ID.'),
    ],
    CUSTOM_TOKENS_SCHEMA_TYPE => [
      'name' => t('Schema'),
      'description' => t('Contact information from the theme settings.'),
    ],
    CUSTOM_TOKENS_LEGACY_SCHEMA_TYPE => [
      'name' => t('Schema (deprecated)'),
      'description' => t('Deprecated alias of [schema:*]. Use [schema:provider], [schema:phones], [schema:address] instead.'),
    ],
  ];

  // Токены обоих типов совпадают — соберём один массив и переиспользуем.
  $schema_tokens = [
    'provider' => [
      'name' => t('Provider'),
      'description' => t('Displays the provider.'),
    ],
    'phones' => [
      'name' => t('Phones'),
      'description' => t('Displays the phones.'),
    ],
    'address' => [
      'name' => t('Address'),
      'description' => t('Displays the address.'),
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
      CUSTOM_TOKENS_SCHEMA_TYPE => $schema_tokens,
      CUSTOM_TOKENS_LEGACY_SCHEMA_TYPE => $schema_tokens,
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
      if (!$node instanceof NodeInterface) {
        continue;
      }

      // Зависимость — на сущность, а не на отрендеренный markup:
      // иначе токен не сбросится при изменении ноды.
      $bubbleable_metadata->addCacheableDependency($node);

      $build = \Drupal::entityTypeManager()
        ->getViewBuilder('node')
        ->view($node, 'teaser');
      $replacements[$original] = \Drupal::service('renderer')->render($build);
    }
  }

  // Старый и новый типы обрабатываются одним и тем же кодом:
  // различается только deprecation-лог для legacy.
  if ($type === CUSTOM_TOKENS_SCHEMA_TYPE || $type === CUSTOM_TOKENS_LEGACY_SCHEMA_TYPE) {
    if ($type === CUSTOM_TOKENS_LEGACY_SCHEMA_TYPE) {
      foreach ($tokens as $name => $original) {
        @trigger_error(
          sprintf('Token type "%s" is deprecated in custom_tokens and will be removed. Use "[schema:%s]" instead of "[%s:%s]".', $type, $name, $type, $original),
          E_USER_DEPRECATED
        );
      }

      \Drupal::logger('custom_tokens')->warning('Deprecated [shema:*] tokens found. Replace with [schema:*]. Originals: @originals', [
        '@originals' => implode(', ', array_values($tokens)),
      ]);
    }

    $schema_settings = \Drupal::service(ThemeSettingsProvider::class)
        ->getSetting('mri_settings')['shema'] ?? [];

    foreach ($tokens as $name => $original) {
      $value = $schema_settings[$name]['value'] ?? NULL;
      if ($value !== NULL && $value !== '') {
        // Значение приходит из text_format в настройках темы и уже
        // отфильтровано — оборачиваем в Markup, чтобы не пройти
        // санитизацию повторно.
        $replacements[$original] = Markup::create((string) $value);
      }
    }

    // Токен зависит от конфига темы: правка настроек сбросит кэш.
    $bubbleable_metadata->addCacheableDependency(\Drupal::config('mri.settings'));
  }

  return $replacements;
}
