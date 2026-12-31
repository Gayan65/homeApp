/**
 * Gives the bar with Android's buttons the app's background colour
 * (`backgroundColor` in app.json). Phones with gesture navigation need nothing:
 * the app is drawn behind the gesture line.
 *
 * - Android 10 and newer: the bar is transparent, but the system lays a tint
 *   behind three buttons. A theme value turns that off.
 * - Android 9 and older: React Native paints the bar itself, light or dark by
 *   the phone's theme, so the colour is set again in MainActivity.
 */
const { AndroidConfig, withAndroidStyles, withMainActivity } = require('expo/config-plugins');

const MARKER = '// navigation-bar-color';

function paintInMainActivity(source, color) {
  if (source.includes(MARKER)) return source;
  const method = `
  ${MARKER}
  override fun onWindowFocusChanged(hasFocus: Boolean) {
    super.onWindowFocusChanged(hasFocus)
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
      window.navigationBarColor = android.graphics.Color.parseColor("${color}")
      androidx.core.view.WindowInsetsControllerCompat(window, window.decorView)
        .isAppearanceLightNavigationBars = false
    }
  }
`;
  const anchor = /class MainActivity\s*:\s*ReactActivity\(\)\s*\{/;
  if (!anchor.test(source)) {
    throw new Error('withNavigationBarColor: MainActivity does not look as expected');
  }
  return source.replace(anchor, (match) => match + method);
}

module.exports = function withNavigationBarColor(config) {
  const color = config.backgroundColor;
  if (!color) throw new Error('withNavigationBarColor: set "backgroundColor" in app.json');

  config = withAndroidStyles(config, (styles) => {
    styles.modResults = AndroidConfig.Styles.assignStylesValue(styles.modResults, {
      add: true,
      parent: AndroidConfig.Styles.getAppThemeGroup(),
      name: 'android:enforceNavigationBarContrast',
      value: 'false',
      targetApi: '29',
    });
    return styles;
  });

  return withMainActivity(config, (activity) => {
    activity.modResults.contents = paintInMainActivity(activity.modResults.contents, color);
    return activity;
  });
};
