<?php

namespace Drupal\max_webform_handler\Plugin\WebformHandler;

use Drupal;
use Drupal\Core\Form\FormStateInterface;
use Drupal\webform\Element\WebformMessage;
use Drupal\webform\Plugin\WebformHandlerBase;
use Drupal\webform\WebformSubmissionInterface;
use GuzzleHttp\Exception\RequestException;
use GuzzleHttp\Exception\TransferException;

/**
 * Form submission handler.
 *
 * @WebformHandler(
 *   id = "max_bot_post",
 *   label = @Translation("Max Webhook"),
 *   description = @Translation("Max bot form post."),
 *   category = @Translation("External"),
 *   cardinality = \Drupal\webform\Plugin\WebformHandlerInterface::CARDINALITY_UNLIMITED,
 *   results = \Drupal\webform\Plugin\WebformHandlerInterface::RESULTS_PROCESSED,
 *   submission = \Drupal\webform\Plugin\WebformHandlerInterface::SUBMISSION_OPTIONAL,
 * )
 */

class MaxBotPostWebformHandler extends WebformHandlerBase {
  /**
   * List of unsupported webform submission properties.
   *
   * The below properties will not being included in a remote post.
   *
   * @var array
   */
  protected $unsupportedProperties = [
    'metatag',
  ];

  /**
   * {@inheritdoc}
   */
  public function defaultConfiguration() {
    // We can't inject the entity field manager dependency because
    // RemotePostWebformHandler::defaultConfiguration() is called with in
    // RemotePostWebformHandler::create().
    // @see \Drupal\webform\Plugin\WebformHandlerBase::create
    // @see https://www.drupal.org/project/webform/issues/3285846
    /** @var \Drupal\Core\Entity\EntityFieldManagerInterface $entity_field_manager */
    $entity_field_manager = \Drupal::service('entity_field.manager');
    $field_names = array_keys($entity_field_manager->getBaseFieldDefinitions('webform_submission'));
    $excluded_data = array_combine($field_names, $field_names);

    return [
      'bot_token' => '',
      'chat_id' => '',
      'excluded_data' => $excluded_data,
    ];
  }

  /**
   * {@inheritdoc}
   */
  public function getSummary() {
    $settings = $this->getSettings();

    return [
        '#settings' => $settings,
      ] + parent::getSummary();
  }

  /**
   * {@inheritdoc}
   */
  public function buildConfigurationForm(array $form, FormStateInterface $form_state) {
    $webform = $this->getWebform();

    $form['bot_settings'] = [
      '#type' => 'fieldset',
      '#title' => $this->t('Max bot settings'),
    ];

    $form['bot_settings']['bot_token'] = [
      '#type' => 'textfield',
      '#title' => $this->t('Bot token'),
      '#description' => $this->t('Enter the Bot Token.'),
      '#default_value' => $this->configuration['bot_token'],
      '#maxlength' => NULL,
    ];

    $form['bot_settings']['chat_id'] = [
      '#type' => 'textfield',
      '#title' => $this->t('Chat ID'),
      '#description' => $this->t('Enter the Chat ID.'),
      '#default_value' => $this->configuration['chat_id'],
      '#maxlength' => NULL,
    ];

    // Submission data.
    $form['submission_data'] = [
      '#type' => 'details',
      '#title' => $this->t('Submission data'),
    ];

    // Display warning about file uploads.
    if ($this->getWebform()->hasManagedFile()) {
      $form['submission_data']['managed_file_message'] = [
        '#type' => 'webform_message',
        '#message_message' => $this->t('Upload files will include the file\'s id, name, uri, and data (<a href=":href">Base64</a> encode).', [':href' => 'https://en.wikipedia.org/wiki/Base64']),
        '#message_type' => 'warning',
        '#message_close' => TRUE,
        '#message_id' => 'webform_node.references',
        '#message_storage' => WebformMessage::STORAGE_SESSION,
        '#states' => [
          'visible' => [
            ':input[name="settings[file_data]"]' => ['checked' => TRUE],
          ],
        ],
      ];
      $form['submission_data']['managed_file_message_no_data'] = [
        '#type' => 'webform_message',
        '#message_message' => $this->t("Upload files will include the file's id, name and uri."),
        '#message_type' => 'warning',
        '#message_close' => TRUE,
        '#message_id' => 'webform_node.references',
        '#message_storage' => WebformMessage::STORAGE_SESSION,
        '#states' => [
          'visible' => [
            ':input[name="settings[file_data]"]' => ['checked' => FALSE],
          ],
        ],
      ];
    }

    $form['submission_data']['excluded_data'] = [
      '#type' => 'webform_excluded_columns',
      '#title' => $this->t('Posted data'),
      '#title_display' => 'invisible',
      '#webform_id' => $webform->id(),
      '#required' => TRUE,
      '#default_value' => $this->configuration['excluded_data'],
    ];

    $this->elementTokenValidate($form);

    return $this->setSettingsParents($form);
  }

  /**
   * {@inheritdoc}
   */
  public function submitConfigurationForm(array &$form, FormStateInterface $form_state) {
    parent::submitConfigurationForm($form, $form_state);
    $this->applyFormStateToConfiguration($form_state);
  }

  /**
   * {@inheritdoc}
   */
  public function postSave(WebformSubmissionInterface $webform_submission, $update = TRUE) {
    $this->remotePost($webform_submission->getState(), $webform_submission);
    //$this->messenger()->addMessage();
  }

  /**
   * Execute a remote post.
   *
   * @param string $state
   *   The state of the webform submission.
   * @param \Drupal\webform\WebformSubmissionInterface $webform_submission
   *   The webform submission to be posted.
   */

  protected function remotePost($state, WebformSubmissionInterface $webform_submission) {
    if ($state != 'completed') {
      return;
    }

    $settings = $this->getSettings();

    if (empty($settings['bot_token']) || empty($settings['chat_id'])) {
      return;
    }

    $request_url = "https://platform-api2.max.ru/messages?chat_id=" . $settings['chat_id'];

    $client = \Drupal::httpClient();

    try {
      $data = $this->getRequestData($webform_submission);
      //$this->messenger()->addMessage($state);

      $client->post($request_url,
        [
          'headers' => array(
            'Authorization' => $settings['bot_token'],
            'Content-Type' => 'application/json'
          ),
          'body' => json_encode(['text'=> $data, 'format'=> 'markdown'], JSON_UNESCAPED_UNICODE)
        ]
      );
    }
    catch (TransferException $request_exception) {
      $message = $request_exception->getMessage();

      // Подробности — в лог, чтобы не светить их на странице.
      Drupal::logger('max_webform_handler')->error('MAX post failed: @msg', ['@msg' => $message]);

      // Пользователю — короткое понятное сообщение.
      Drupal::messenger()->addMessage($this->t('Failed to send message to MAX.'), 'error');
      return;
    }
  }

  /**
   * Get a webform submission's request data.
   *
   * @param \Drupal\webform\WebformSubmissionInterface $webform_submission
   *   The webform submission to be posted.
   *
   * @return string
   *   A webform submission converted to an associative array.
   */
  protected function getRequestData(WebformSubmissionInterface $webform_submission) {
    // Get submission and elements data.
    $data = $webform_submission->toArray(TRUE);
    // Remove unsupported properties from data.
    // These are typically added by other module's like metatag.
    $unsupported_properties = array_combine($this->unsupportedProperties, $this->unsupportedProperties);
    $data = array_diff_key($data, $unsupported_properties);

    // Flatten data and prioritize the element data over the
    // webform submission data.
    $element_data = $data['data'];
    unset($data['data']);
    $data = $element_data + $data;

    // Excluded selected submission data.
    $data = array_diff_key($data, $this->configuration['excluded_data']);
    $data = array_filter($data);

    // Append uploaded file name, uri, and base64 data to data.
    $webform = $this->getWebform();

    foreach ($data as $element_key => $element_value) {
      $element = $webform->getElement($element_key);

      if (is_array($element_value)) {
        $element_value = implode(", ", $element_value);
      }

      $data[$element_key] = "**" . $element['#title'] ."**: ". $element_value;
    }

    $message_title = "**" . mb_strtoupper($webform->label()) . "**";
    $data = $message_title . "\n\n" . implode("\n", $data);

    return $data;
  }
}
