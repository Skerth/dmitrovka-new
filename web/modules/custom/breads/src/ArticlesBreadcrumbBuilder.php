<?php

/**
 * @file
 * Contains Drupal\breads\ServicesBreadcrumbBuilder.
 */

namespace Drupal\breads;

use Drupal\Core\StringTranslation\StringTranslationTrait;
use Drupal\Core\Breadcrumb\Breadcrumb;
use Drupal\Core\Breadcrumb\BreadcrumbBuilderInterface;
use Drupal\Core\Link;
use Drupal\Core\Url;
use Drupal\Core\Routing\RouteMatchInterface;
use Drupal\node\NodeInterface;

/**
 * Class ServicesBreadcrumbBuilder.
 */
class ArticlesBreadcrumbBuilder implements BreadcrumbBuilderInterface {
  # Необходимо чтобы использовать $this->t().
  use StringTranslationTrait;

  /**
   * {@inheritdoc}
   */
  public function applies(RouteMatchInterface $route_match) {
    $node = $route_match->getParameter('node');
    # Только если мы находимся на странице сущности node типа service.
    return $node instanceof NodeInterface && $node->getType() == 'article';
  }

  /**
   * {@inheritdoc}
   */
  public function build(RouteMatchInterface $route_match) {
    $breadcrumb = new Breadcrumb();
    $node = $route_match->getParameter('node');
    # Добавляем 1-ю крошку на главную страницу.
    $links = [Link::createFromRoute($this->t('Home'), '<front>')];
    # 2-ю крошку на Статьи.
    $links[] = Link::fromTextAndUrl($this->t('Articles'), Url::fromUserInput('/stati'));
    # 4-ю название услуги.
    $links[] = Link::createFromRoute($node->getTitle(), '<none>');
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
