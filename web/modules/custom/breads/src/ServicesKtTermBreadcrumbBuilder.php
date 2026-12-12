<?php

/**
 * @file
 * Contains Drupal\breads\ServicesTermBreadcrumbBuilder.
 */

namespace Drupal\breads;

use Drupal\Core\StringTranslation\StringTranslationTrait;
use Drupal\Core\Breadcrumb\Breadcrumb;
use Drupal\Core\Breadcrumb\BreadcrumbBuilderInterface;
use Drupal\Core\Link;
use Drupal\Core\Url;
use Drupal\Core\Routing\RouteMatchInterface;
use Drupal\taxonomy\TermInterface;

/**
 * Class ServicesBreadcrumbBuilder.
 */
class ServicesKtTermBreadcrumbBuilder implements BreadcrumbBuilderInterface {
  # Необходимо чтобы использовать $this->t().
  use StringTranslationTrait;

  /**
   * {@inheritdoc}
   */
  public function applies(RouteMatchInterface $route_match) {
    $term = $route_match->getParameter('taxonomy_term');
    # Только если мы находимся на странице сущности node типа service.
    return $term instanceof TermInterface && $term->bundle() == 'services_kt';
  }

  /**
   * {@inheritdoc}
   */
  public function build(RouteMatchInterface $route_match) {
    $breadcrumb = new Breadcrumb();
    $term = $route_match->getParameter('taxonomy_term');
    //$node = $route_match->getParameter('node');
    # Добавляем 1-ю крошку на главную страницу.
    $links = [Link::createFromRoute($this->t('Home'), '<front>')];
    # 2-ю крошку на Услуги.
    $links[] = Link::fromTextAndUrl($this->t('Services'), Url::fromUserInput('/uslugi'));
    # 3-ю название услуги.
    $links[] = Link::createFromRoute($term->getName(), '<none>');
    # Указываем контекст для кэширования данной хлебной крошки. В нашем случае
    # будет кэшироваться только для текущего адреса url.
    $breadcrumb->addCacheContexts([
      'url.path',
      'languages:language_url',
      'languages:language_interface',
      'theme',
      'user.permissions',
      'url.path.parent',
      'url.path.is_front',
      'route'
    ]);
    return $breadcrumb->setLinks($links);
  }
}
