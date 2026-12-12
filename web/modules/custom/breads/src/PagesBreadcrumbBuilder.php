<?php

/**
 * @file
 * Contains Drupal\breads\PagesBreadcrumbBuilder.
 */

namespace Drupal\breads;

use Drupal\Core\StringTranslation\StringTranslationTrait;
use Drupal\Core\Breadcrumb\Breadcrumb;
use Drupal\Core\Breadcrumb\BreadcrumbBuilderInterface;
use Drupal\Core\Link;
use Drupal\Core\Url;
use Drupal\Core\Routing\RouteMatchInterface;
use Drupal\node\NodeInterface;
use Drupal\taxonomy\Entity\Term;

/**
 * Class PagesBreadcrumbBuilder.
 */
class PagesBreadcrumbBuilder implements BreadcrumbBuilderInterface {
  # Необходимо чтобы использовать $this->t().
  use StringTranslationTrait;

  /**
   * {@inheritdoc}
   */
  public function applies(RouteMatchInterface $route_match) {
    $node = $route_match->getParameter('node');
    # Только если мы находимся на странице сущности node типа service.
    return $node instanceof NodeInterface && $node->getType() == 'page';
  }

  /**
   * {@inheritdoc}
   */
  public function build(RouteMatchInterface $route_match) {
    $breadcrumb = new Breadcrumb();
    $node = $route_match->getParameter('node');
    # Добавляем 1-ю крошку на главную страницу.
    $links = [Link::createFromRoute($this->t('Home'), '<front>')];

    switch($node->id()) {
      case 7:
        $links[] = Link::createFromRoute($this->t('Services'), '<none>');
        break;
      case 94:
        $links[] = Link::fromTextAndUrl($this->t('About us'), Url::fromUserInput('/o-nas'));
        $links[] = Link::createFromRoute($this->t('Doctors'), '<none>');
        break;
      default:
        $links[] = Link::createFromRoute($node->getTitle(), '<none>');
        break;
    }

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
