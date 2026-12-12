const gulp = require('gulp')
const plumber = require('gulp-plumber')

const styles = require('./styles')

const server = require('browser-sync').create()

function readyReload(cb) {
  server.reload()
  cb()
}

function streamCss() {
  return gulp.src('css/*.css')
    .pipe(server.stream({ match: '**/*.css' }))
}

module.exports = function serve(cb) {
  server.init({
    proxy: {
      target: 'dmitrovka.local',
      ws: true
    },
    notify: false,
    open: true,
    cors: true
  })

  gulp.watch('scss/**/*.scss', gulp.series(styles, streamCss))

  return cb()
}
