import fs from 'fs';
import path from 'path';

function patchAndroidManifest() {
  const manifestPath = path.join('android', 'app', 'src', 'main', 'AndroidManifest.xml');
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Missing AndroidManifest.xml at ${manifestPath}`);
  }

  let xml = fs.readFileSync(manifestPath, 'utf8');
  const permissions = [
    'android.permission.POST_NOTIFICATIONS',
    'android.permission.SCHEDULE_EXACT_ALARM',
  ];
  const toAdd = permissions
    .filter((p) => !xml.includes(p))
    .map((p) => `    <uses-permission android:name="${p}" />`)
    .join('\n');

  if (toAdd) {
    xml = xml.replace('<application', `${toAdd}\n\n    <application`);
    fs.writeFileSync(manifestPath, xml, 'utf8');
  }
}

function findMainActivity(dir) {
  if (!fs.existsSync(dir)) return null;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = findMainActivity(full);
      if (found) return found;
    } else if (entry.name === 'MainActivity.java') {
      return full;
    }
  }
  return null;
}

function patchMainActivity() {
  const javaRoot = path.join('android', 'app', 'src', 'main', 'java');
  const mainActivityPath = findMainActivity(javaRoot);
  if (!mainActivityPath) {
    throw new Error(`Missing MainActivity.java under ${javaRoot}`);
  }

  const existing = fs.readFileSync(mainActivityPath, 'utf8');
  const pkgMatch = existing.match(/^package\s+([^;]+);/m);
  const pkgName = pkgMatch ? pkgMatch[1].trim() : 'com.hallmanager.pro';

  const updated = `package ${pkgName};

import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import androidx.activity.EdgeToEdge;
import androidx.activity.SystemBarStyle;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        EdgeToEdge.enable(
            this,
            SystemBarStyle.dark(Color.parseColor("#070B14")),
            SystemBarStyle.dark(Color.parseColor("#070B14"))
        );

        WindowInsetsControllerCompat controller =
            new WindowInsetsControllerCompat(getWindow(), getWindow().getDecorView());
        controller.setAppearanceLightStatusBars(false);
        controller.setAppearanceLightNavigationBars(false);

        View rootView = findViewById(android.R.id.content);
        if (rootView != null) {
            rootView.setBackgroundColor(Color.parseColor("#070B14"));
            ViewCompat.setOnApplyWindowInsetsListener(rootView, (view, windowInsets) -> {
                Insets bars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars()
                        | WindowInsetsCompat.Type.displayCutout()
                        | WindowInsetsCompat.Type.ime()
                );
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsetsCompat.CONSUMED;
            });
        }
    }
}
`;

  fs.writeFileSync(mainActivityPath, updated, 'utf8');
}

function patchStylesXml() {
  const stylesPath = path.join('android', 'app', 'src', 'main', 'res', 'values', 'styles.xml');
  if (!fs.existsSync(stylesPath)) return;

  let styles = fs.readFileSync(stylesPath, 'utf8');
  if (!styles.includes('android:windowBackground')) {
    styles = styles.replace(
      '<item name="android:background">@null</item>',
      '<item name="android:background">@null</item>\n        <item name="android:windowBackground">#070B14</item>'
    );
    fs.writeFileSync(stylesPath, styles, 'utf8');
  }
}

function patchAppBuildGradle() {
  const gradlePath = path.join('android', 'app', 'build.gradle');
  if (!fs.existsSync(gradlePath)) {
    throw new Error(`Missing build.gradle at ${gradlePath}`);
  }

  let gradle = fs.readFileSync(gradlePath, 'utf8');

  if (!gradle.includes('signingConfigs')) {
    gradle = gradle.replace(
      /([ \t]*)buildTypes\s*\{/,
      `$1signingConfigs {
$1    release {
$1        def ksPath = System.getenv("ANDROID_KEYSTORE_PATH") ?: "release.keystore"
$1        if (file(ksPath).exists() && System.getenv("ANDROID_KEYSTORE_PASSWORD")) {
$1            storeFile file(ksPath)
$1            storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
$1            keyAlias System.getenv("ANDROID_KEY_ALIAS")
$1            keyPassword System.getenv("ANDROID_KEY_PASSWORD")
$1        }
$1    }
$1}
$1buildTypes {`
    );
  }

  if (!gradle.includes('shrinkResources true')) {
    gradle = gradle.replace(
      /([ \t]*)minifyEnabled\s+true/,
      `$1minifyEnabled true
$1shrinkResources true
$1if (signingConfigs.release.storeFile != null) {
$1    signingConfig signingConfigs.release
$1}`
    );
  }

  fs.writeFileSync(gradlePath, gradle, 'utf8');
}

patchAndroidManifest();
patchMainActivity();
patchStylesXml();
patchAppBuildGradle();
console.log('Patched Android manifest, MainActivity safe-area insets, styles, and env-based signing config successfully.');
