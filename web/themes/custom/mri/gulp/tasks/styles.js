const gulp = require('gulp')
const sass = require('gulp-sass')(require('sass'))
const autoprefixer = require('autoprefixer')
const postcss = require('gulp-postcss')
const gulpIf = require('gulp-if')
const plumber = require('gulp-plumber')
const groupMedia = require('gulp-group-css-media-queries')
const sortMedia = require('postcss-sort-media-queries')
const cleanCSS = require('gulp-clean-css')
const sourcemaps = require('gulp-sourcemaps')

module.exports = function styles() {
  const isProduction = process.env.NODE_ENV === 'production'

  const plugins = [
    autoprefixer(),
    sortMedia({ sort: 'mobile-first' }) // порядок: от меньшего min-width к большему
  ]

  return gulp.src('scss/style.scss')
    // plumber страхует остальные плагины (postcss, groupMedia)
    .pipe(plumber())
    .pipe(sourcemaps.init())
    .pipe(sass({
      silenceDeprecations: ['import', 'global-builtin'],
      quietDeps: true,
      loadPaths: ['node_modules']
      // ключевой момент: ошибка печатается с файлом и строкой, поток завершается,
      // задача считается выполненной — watch живёт дальше
    }).on('error', sass.logError))
    // ВАЖНО: gulp-shorthand удалён. Он склеивал background-лонгхенды
    // в шортхенд и ломал многослойные фоны с var() — из-за него
    // .form-select терял background-repeat у SVG-шеврона Bootstrap.
    .pipe(postcss(plugins))
    // все @media переносим в конец файла
    .pipe(groupMedia())
    .pipe(gulpIf(isProduction, cleanCSS({
      level: {
        1: { optimizeBackground: false },  // background не склеивать в шортхенд
        2: { mergeSemantically: false }    // безопасный дефолт, оставлен явно
      }
    })))
    .pipe(gulpIf(!isProduction, sourcemaps.write('.', {
      // пути в карте — от корня сайта, чтобы работали и локально, и на сервере
      mapSources: (sourcePath) => {
        const marker = '/themes/';
        const pos = sourcePath.lastIndexOf(marker);
        return pos !== -1 ? sourcePath.slice(pos) : sourcePath;
      }
    })))
    .pipe(gulp.dest('css'))
}
