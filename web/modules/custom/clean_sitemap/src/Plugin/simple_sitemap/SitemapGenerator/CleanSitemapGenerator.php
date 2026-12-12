<?php

/**
 * @file
 * Modern sitemap generator plugin: loc, lastmod and hreflang only.
 */

declare(strict_types=1);

namespace Drupal\clean_sitemap\Plugin\simple_sitemap\SitemapGenerator;

use Drupal\simple_sitemap\Plugin\simple_sitemap\SitemapGenerator\DefaultSitemapGenerator;

/**
 * Modern sitemap generator.
 *
 * Emits only the elements that search engines actually use:
 * loc, lastmod and hreflang alternate links. Omits priority and
 * changefreq (ignored by Google) and image extensions.
 *
 * @SitemapGenerator(
 *   id = "clean",
 *   label = @Translation("Modern sitemap generator"),
 *   description = @Translation("Standard hreflang sitemap with loc, lastmod and alternate links only — no priority, changefreq or images."),
 * )
 */
class CleanSitemapGenerator extends DefaultSitemapGenerator {

  /**
   * XHTML namespace for hreflang alternate links.
   *
   * Declared unconditionally: alternate URLs can arrive even on a site
   * that isMultilingual() considers monolingual. An undeclared prefix is
   * a fatal XML parse error, while a redundant namespace is valid.
   */
  protected const XMLNS_XHTML = 'http://www.w3.org/1999/xhtml';

  /**
   * {@inheritdoc}
   */
  protected function addSitemapAttributes(): void {
    $attributes = [
      'xmlns' => self::XMLNS,
      'xmlns:xhtml' => self::XMLNS_XHTML,
      'xmlns:image' => self::XMLNS_IMAGE,
    ];

    $this->moduleHandler->alter('simple_sitemap_attributes', $attributes, $this->sitemap);

    foreach ($attributes as $name => $value) {
      $this->writer->writeAttribute($name, $value);
    }
  }

  /**
   * {@inheritdoc}
   */
  protected function addUrl(array $url_data): void {
    if (!isset($url_data['url'])) {
      return;
    }

    $this->writer->writeElement('loc', $url_data['url']);

    // lastmod — единственное метаданное, которое Google учитывает
    // при планировании краулинга. Пишем только если модуль его дал:
    // недостоверный lastmod снижает доверие поисковиков ко всему тегу.
    if (!empty($url_data['lastmod'])) {
      $this->writer->writeElement('lastmod', $url_data['lastmod']);
    }

    // Связки переводов — рекомендуемый способ передать hreflang.
    if (!empty($url_data['alternate_urls'])) {
      $this->addAlternateUrls($url_data['alternate_urls']);
    }
  }

}
