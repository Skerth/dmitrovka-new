<?php

namespace Drupal\mri\Hook;

use Drupal\Core\DependencyInjection\ContainerInjectionInterface;
use Drupal\Core\Extension\ThemeSettingsProvider;
use Drupal\Core\Form\FormStateInterface;
use Drupal\Core\Hook\Attribute\Hook;
use Drupal\Core\Routing\RouteMatchInterface;
use Symfony\Component\DependencyInjection\ContainerInterface;
use Symfony\Component\HttpFoundation\RequestStack;
use Drupal\Core\Extension\ModuleHandlerInterface;
use Drupal\Core\Session\AccountProxyInterface;

/**
 * Hook implementations for MRI.
 */
class MriHooks implements ContainerInjectionInterface {
  public function __construct(
    private readonly ThemeSettingsProvider $settingsProvider,
    private readonly RequestStack $requestStack,
    private readonly RouteMatchInterface $routeMatch,
    private readonly ModuleHandlerInterface $moduleHandler,
    private readonly AccountProxyInterface $currentUser,
  ) {}

  public static function create(ContainerInterface $container): static {
    return new static(
      $container->get(ThemeSettingsProvider::class),
      $container->get('request_stack'),
      $container->get('current_route_match'),
    );
  }

  /**
   * Подключает схемо-переключатель на всех страницах.
   */
  #[Hook('page_attachments_alter')]
  public function pageAttachmentsAlter(array &$page): void {
    $page['#attached']['library'][] = 'mri/init';

    // Стили Navigation — только если бары реально рендерятся.
    if ($this->moduleHandler->moduleExists('navigation')
      && $this->currentUser->hasPermission('access navigation')) {
      $page['#attached']['library'][] = 'mri/navigation';
      $page['#cache']['contexts'][] = 'user.permissions';
    }
  }

  /**
   * Дефолт светлой темы до срабатывания inline-скрипта в html.html.twig.
   *
   * Скрипт слушает prefers-color-scheme и при тёмной схеме ОС/браузера
   * синхронно (до первого рендера CSS) меняет атрибут на dark.
   * Пользователям без JS остаётся светлая тема — безопасный fallback.
   */
  #[Hook('preprocess_html')]
  public function preprocessHtml(array &$variables): void {
    $mri = $this->settingsProvider->getSetting('mri_settings', $variables['theme'] ?? NULL) ?? [];
    $mode = $mri['theme_appearance']['color_scheme'] ?? 'auto';

    // Для auto оставляем light как fallback до срабатывания JS.
    $variables['html_attributes']->setAttribute(
      'data-bs-theme',
      $mode === 'dark' ? 'dark' : 'light',
      );
  }

  /**
   * Предлагает варианты шаблона вебформы: модальное окно или полная страница.
   *
   * В модальном окне (openModalAjax) в запросе есть либо _wrapper_format=drupal_modal,
   * либо кастомный флаг is_modal — подмешиваем суффикс __modal.
   * На полных страницах вебформ (route parameter 'webform') — __full.
   */
  #[Hook('theme_suggestions_webform_alter')]
  public function themeSuggestionsWebformAlter(array &$suggestions, array $vars, string $hook): void {
    $request = $this->requestStack->getCurrentRequest();

    if ($request->query->get('_wrapper_format') === 'drupal_modal' || $request->query->get('is_modal')) {
      $suggestions[] = 'webform__modal';
      return;
    }

    if ($this->routeMatch->getParameter('webform')) {
      $suggestions[] = 'webform__full';
    }
  }

  /**
   * Implements hook_preprocess_image_widget().
   */
  #[Hook('preprocess_image_widget')]
  public function preprocessImageWidget(array &$variables): void {
    $data = &$variables['data'];
    // This prevents image widget templates from rendering preview container
    // HTML to users that do not have permission to access these previews.
    // @todo revisit in https://drupal.org/node/953034
    // @todo revisit in https://drupal.org/node/3114318
    if (isset($data['preview']['#access']) && $data['preview']['#access'] === FALSE) {
      unset($data['preview']);
    }
  }

  /**
   * Implements hook_form_system_theme_settings_alter().
   */
  #[Hook('form_system_theme_settings_alter')]
  public function formSystemThemeSettingsAlter(array &$form, FormStateInterface $form_state, ?string $form_id = NULL): void {
    $theme = $form_state->getBuildInfo()['args'][0] ?? NULL;
    $settings = $this->settingsProvider->getSetting('mri_settings', $theme) ?? [];

    $form['mri_settings'] = [
      '#type' => 'fieldset',
      '#title' => 'Settings',
      '#open' => TRUE,
      '#tree' => TRUE,
    ];
    $form['mri_settings'] += $this->buildSettingsFields($settings);
  }

  private function buildSettingsFields(array $settings): array {
    return [
      'theme_appearance' => [
          '#type' => 'fieldset',
          '#title' => 'Настройки темы',
          '#open' => TRUE,
        ] + $this->buildThemeAppearanceFields($settings['theme_appearance'] ?? []),
      'site_name' => [
        '#type' => 'textfield',
        '#title' => 'Site name',
        '#default_value' => $settings['site_name'] ?? '',
      ],
      'company_name' => [
        '#type' => 'textfield',
        '#title' => 'Название организации',
        '#default_value' => $settings['company_name'] ?? '',
      ],
      'license' => [
        '#type' => 'textfield',
        '#title' => 'Лицензия организации',
        '#default_value' => $settings['license'] ?? '',
      ],
      'how_to_get' => [
        '#type' => 'text_format',
        '#title' => 'Как пройти к центру',
        '#format' => $settings['how_to_get']['format'] ?? 'html',
        '#allowed_formats' => ['html'],
        '#default_value' => $settings['how_to_get']['value'] ?? '',
      ],
      'footer' => $this->buildFooterFieldset($settings['footer'] ?? []),
      'contacts' => $this->buildContactsFieldset($settings['contacts'] ?? []),
      'address' => $this->buildAddressFieldset($settings['address'] ?? []),
      'yandex' => $this->buildYandexFieldset($settings['yandex'] ?? []),
    ];
  }

  private function buildThemeAppearanceFields(array $settings): array {
    return [
      'color_scheme' => [
        '#type' => 'radios',
        '#title' => 'Цветовая схема',
        '#options' => [
          'auto' => 'Авто (как в системе)',
          'light' => 'Светлая',
          'dark' => 'Тёмная',
        ],
        '#default_value' => $settings['color_scheme'] ?? 'auto',
      ],
    ];
  }

  private function buildFooterFieldset(array $settings): array {
    return [
      '#type' => 'fieldset',
      '#title' => 'Подвал',
      '#open' => TRUE,
    ]+ [
        'nav_site' => [
          '#type' => 'text_format',
          '#title' => 'Меню - разделы сайта',
          '#format' => $settings['nav_site']['format'] ?? 'html',
          '#allowed_formats' => ['html'],
          '#default_value' => $settings['nav_site']['value'] ?? '',
        ],
        'nav_patients' => [
          '#type' => 'text_format',
          '#title' => 'Меню - пациентам',
          '#format' => $settings['nav_patients']['format'] ?? 'html',
          '#allowed_formats' => ['html'],
          '#default_value' => $settings['nav_patients']['value'] ?? '',
        ],
        'legal' => [
          '#type' => 'text_format',
          '#title' => 'Описание организации',
          '#format' => $settings['legal']['format'] ?? 'html',
          '#allowed_formats' => ['html'],
          '#default_value' => $settings['legal']['value'] ?? '',
        ],
        'legal_links' => [
          '#type' => 'text_format',
          '#title' => 'Ссылки на политики',
          '#format' => $settings['legal_links']['format'] ?? 'html',
          '#allowed_formats' => ['html'],
          '#default_value' => $settings['legal_links']['value'] ?? '',
        ],
      ];
  }

  private function buildContactsFieldset(array $settings): array {
    return [
        '#type' => 'fieldset',
        '#title' => 'Контакты',
        '#open' => TRUE,
      ] + [
        'tel' => [
          '#type' => 'textfield',
          '#title' => 'Номер телефона для ссылок <i>tel:</i>',
          '#description' => 'Используется в href="tel:"',
          '#default_value' => $settings['tel'] ?? '',
        ],
        'phone' => [
          '#type' => 'textfield',
          '#title' => 'Номер телефона',
          '#description' => 'Оформленный номер телефона',
          '#default_value' => $settings['phone'] ?? '',
        ],
        'email' => [
          '#type' => 'textfield',
          '#title' => 'Email',
          '#default_value' => $settings['email'] ?? '',
        ],
        'max_chat' => [
          '#type' => 'textfield',
          '#title' => 'Ссылка на чат MAX',
          '#default_value' => $settings['max_chat'] ?? '',
        ],
        'dzen' => [
          '#type' => 'textfield',
          '#title' => 'Dzen',
          '#default_value' => $settings['dzen'] ?? '',
        ],
        'vk' => [
          '#type' => 'textfield',
          '#title' => 'VK',
          '#default_value' => $settings['vk'] ?? '',
        ],
        'ok' => [
          '#type' => 'textfield',
          '#title' => 'Одноклассники',
          '#default_value' => $settings['ok'] ?? '',
        ],
        'ya_map' => [
          '#type' => 'textfield',
          '#title' => 'Яндекс Карты',
          '#default_value' => $settings['ya_map'] ?? '',
        ],
        '2gis' => [
          '#type' => 'textfield',
          '#title' => '2ГИС',
          '#default_value' => $settings['2gis'] ?? '',
        ],
        'zoon' => [
          '#type' => 'textfield',
          '#title' => 'Zoon',
          '#default_value' => $settings['zoon'] ?? '',
        ],
        'docdoc' => [
          '#type' => 'textfield',
          '#title' => 'Сбер Здоровье (DocDoc)',
          '#default_value' => $settings['docdoc'] ?? '',
        ],
        'doctu' => [
          '#type' => 'textfield',
          '#title' => 'Докту',
          '#default_value' => $settings['doctu'] ?? '',
        ],
      ];
  }

  private function buildAddressFieldset(array $settings): array {
    return [
      '#type' => 'fieldset',
      '#title' => 'Address',
      '#open' => TRUE,
    ] + [
        'postal_code' => [
          '#type' => 'textfield',
          '#title' => 'Индекс',
          '#default_value' => $settings['postal_code'] ?? '',
        ],
        'addressCountry' => [
          '#type' => 'textfield',
          '#title' => 'Страна',
          '#default_value' => $settings['addressCountry'] ?? 'RU',
        ],
        'addressLocality' => [
          '#type' => 'textfield',
          '#title' => 'Город',
          '#default_value' => $settings['addressLocality'] ?? 'Москва',
        ],
        'streetAddress' => [
          '#type' => 'textfield',
          '#title' => 'Адрес',
          '#default_value' => $settings['streetAddress'] ?? '',
        ],
        'hours' => [
          '#type' => 'textfield',
          '#title' => 'Часы работы',
          '#default_value' => $settings['hours'] ?? '',
        ],
      ];
  }

  private function buildYandexFieldset(array $settings): array {
    return [
        '#type' => 'fieldset',
        '#title' => 'Yandex',
        '#open' => TRUE,
      ] + [
        'id_yandex' => [
          '#type' => 'textfield',
          '#title' => 'ID Яндекс.Метрика',
          '#default_value' => $settings['id_yandex'] ?? '',
        ],
        'apikey_ya_map' => [
          '#type' => 'textfield',
          '#title' => 'Ключ к API Яндекс Карт',
          '#default_value' => $settings['apikey_ya_map'] ?? '',
        ],
        'all_map_objects' => [
          '#type' => 'text_format',
          '#title' => 'All map objects',
          '#format' => $settings['all_map_objects']['format'] ?? 'html',
          '#allowed_formats' => ['html'],
          '#default_value' => $settings['all_map_objects']['value'] ?? '',
        ],
      ];
  }

  /**
   * Implements hook_js_settings_alter().
   */
  #[Hook('js_settings_alter')]
  public function jsSettingsAlter(array &$settings): void {
    $mri = $this->settingsProvider->getSetting('mri_settings') ?? [];
    $yandex = $mri['yandex'] ?? [];

    $settings['mri'] = [
      'colorScheme' => (string) ($mri['theme_appearance']['color_scheme'] ?? 'auto'),
      'idYandex' => (string) ($yandex['id_yandex'] ?? ''),
      'apikeyYaMap' => (string) ($yandex['apikey_ya_map'] ?? ''),
      'allMapObjects' => (string) ($yandex['all_map_objects']['value'] ?? ''),
    ];
  }

  /**
   * Implements hook_preprocess_page().
   */
  #[Hook('preprocess_page')]
  public function preprocessPage(array &$vars): void {
    $vars['mri_settings'] = $this->settingsProvider->getSetting('mri_settings', $vars['theme'] ?? NULL) ?? [];
  }
}
