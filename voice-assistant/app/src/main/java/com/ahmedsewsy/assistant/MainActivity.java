package com.ahmedsewsy.assistant;

import android.Manifest;
import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileReader;
import java.util.ArrayList;
import java.util.List;

/** The one screen: it shows what the assistant is doing, and takes typed commands too. */
public class MainActivity extends Activity implements AssistantService.Listener {

    private static final int REQ_PERMISSIONS = 100;
    private static final int BG = 0xFF0B0F14;
    private static final int CARD = 0xFF161D26;
    private static final int TEXT = 0xFFE6EDF3;
    private static final int MUTED = 0xFF8B98A5;
    private static final int ACCENT = 0xFF7FD1AE;
    private static final int WARN = 0xFFF2B880;

    private TextView statusView;
    private TextView heardView;
    private TextView replyView;
    private TextView logView;
    private EditText input;
    private Button toggle;
    private final List<String> log = new ArrayList<>();
    private final Handler main = new Handler(Looper.getMainLooper());

    private final BroadcastReceiver reminderReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            String text = intent.getStringExtra("text");
            addLog("⏰ التنبيه اشتغل: " + text);
            setText(replyView, "⏰ فاكرك: " + text);
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        setContentView(buildUi());
        AssistantService.setListener(this);
        askForPermissions();
        handleIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIntent(intent);
    }

    @Override
    protected void onResume() {
        super.onResume();
        AssistantService.setListener(this);
        IntentFilter f = new IntentFilter(AssistantService.ACTION_REMINDER_FIRED);
        if (Build.VERSION.SDK_INT >= 33) {
            registerReceiver(reminderReceiver, f, Context.RECEIVER_NOT_EXPORTED);
        } else {
            registerReceiver(reminderReceiver, f);
        }
        if (hasMic()) {
            startAssistant();
        }
        refreshToggle();
    }

    @Override
    protected void onPause() {
        super.onPause();
        try {
            unregisterReceiver(reminderReceiver);
        } catch (Exception ignored) {
        }
    }

    @Override
    protected void onDestroy() {
        AssistantService.setListener(null);
        super.onDestroy();
    }

    // ------------------------------------------------------------------ screen

    private int dp(float value) {
        return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, value,
                getResources().getDisplayMetrics());
    }

    private View card(String label, TextView value) {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setBackground(rounded(CARD, 18));
        box.setPadding(dp(16), dp(12), dp(16), dp(14));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.topMargin = dp(10);
        box.setLayoutParams(lp);

        TextView l = new TextView(this);
        l.setText(label);
        l.setTextColor(MUTED);
        l.setTextSize(13);
        box.addView(l);

        value.setTextColor(TEXT);
        value.setTextSize(17);
        value.setPadding(0, dp(4), 0, 0);
        box.addView(value);
        return box;
    }

    private GradientDrawable rounded(int color, float radiusDp) {
        GradientDrawable d = new GradientDrawable();
        d.setColor(color);
        d.setCornerRadius(dp(radiusDp));
        return d;
    }

    private Button button(String label, int textColor) {
        Button b = new Button(this);
        b.setText(label);
        b.setAllCaps(false);
        b.setTextSize(15);
        b.setTextColor(textColor);
        b.setBackground(rounded(CARD, 16));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0,
                ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        lp.setMarginEnd(dp(8));
        b.setLayoutParams(lp);
        return b;
    }

    private View buildUi() {
        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(BG);
        scroll.setFillViewport(true);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(20), dp(28), dp(20), dp(28));
        scroll.addView(root);

        TextView title = new TextView(this);
        title.setText("المساعد الصوتي");
        title.setTextColor(TEXT);
        title.setTextSize(26);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        root.addView(title);

        TextView hint = new TextView(this);
        hint.setText("قول «يا عز» وبعدها أمرك: شغّل قرآن، وقف، كمّل، الساعة كام، فكرني بكذا.");
        hint.setTextColor(MUTED);
        hint.setTextSize(14);
        hint.setPadding(0, dp(6), 0, dp(4));
        root.addView(hint);

        statusView = new TextView(this);
        statusView.setText("واقف");
        statusView.setTextColor(ACCENT);
        statusView.setTextSize(18);
        statusView.setTypeface(Typeface.DEFAULT_BOLD);
        LinearLayout.LayoutParams slp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        slp.topMargin = dp(14);
        statusView.setLayoutParams(slp);
        root.addView(statusView);

        heardView = new TextView(this);
        heardView.setText("—");
        root.addView(card("سمعت", heardView));

        replyView = new TextView(this);
        replyView.setText("—");
        root.addView(card("رديت", replyView));

        LinearLayout row1 = new LinearLayout(this);
        row1.setOrientation(LinearLayout.HORIZONTAL);
        LinearLayout.LayoutParams r1lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        r1lp.topMargin = dp(14);
        row1.setLayoutParams(r1lp);

        toggle = button("ابدأ الاستماع", BG);
        toggle.setBackground(rounded(ACCENT, 16));
        toggle.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                if (AssistantService.isRunning()) {
                    stopAssistant();
                } else {
                    startAssistant();
                }
                main.postDelayed(new Runnable() {
                    @Override
                    public void run() {
                        refreshToggle();
                    }
                }, 400);
            }
        });
        row1.addView(toggle);

        Button quran = button("شغّل قرآن", TEXT);
        quran.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                send("شغل قرآن");
            }
        });
        row1.addView(quran);
        root.addView(row1);

        LinearLayout row2 = new LinearLayout(this);
        row2.setOrientation(LinearLayout.HORIZONTAL);
        LinearLayout.LayoutParams r2lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        r2lp.topMargin = dp(8);
        row2.setLayoutParams(r2lp);

        Button pause = button("وقف", TEXT);
        pause.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                send("وقف");
            }
        });
        row2.addView(pause);

        Button resume = button("كمّل", TEXT);
        resume.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                send("كمل");
            }
        });
        row2.addView(resume);

        Button time = button("الساعة", TEXT);
        time.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                send("الساعة كام");
            }
        });
        row2.addView(time);
        root.addView(row2);

        LinearLayout inputRow = new LinearLayout(this);
        inputRow.setOrientation(LinearLayout.HORIZONTAL);
        LinearLayout.LayoutParams ilp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        ilp.topMargin = dp(12);
        inputRow.setLayoutParams(ilp);

        input = new EditText(this);
        input.setHint("اكتب أمرك هنا");
        input.setHintTextColor(MUTED);
        input.setTextColor(TEXT);
        input.setTextSize(16);
        input.setSingleLine(true);
        input.setInputType(InputType.TYPE_CLASS_TEXT);
        input.setBackground(rounded(CARD, 16));
        input.setPadding(dp(14), dp(10), dp(14), dp(10));
        LinearLayout.LayoutParams inlp = new LinearLayout.LayoutParams(0,
                ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        inlp.setMarginEnd(dp(8));
        input.setLayoutParams(inlp);
        inputRow.addView(input);

        Button send = button("نفّذ", BG);
        send.setBackground(rounded(ACCENT, 16));
        send.setLayoutParams(new LinearLayout.LayoutParams(dp(84),
                ViewGroup.LayoutParams.WRAP_CONTENT));
        send.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                String text = input.getText().toString().trim();
                if (!text.isEmpty()) {
                    input.setText("");
                    send(text);
                }
            }
        });
        inputRow.addView(send);
        root.addView(inputRow);

        logView = new TextView(this);
        logView.setTextColor(MUTED);
        logView.setTextSize(13);
        logView.setPadding(0, dp(18), 0, 0);
        logView.setLineSpacing(dp(3), 1f);
        logView.setText("—");
        root.addView(logView);

        return scroll;
    }

    private void setText(final TextView view, final String text) {
        main.post(new Runnable() {
            @Override
            public void run() {
                view.setText(text);
            }
        });
    }

    private void addLog(String line) {
        log.add(line);
        while (log.size() > 8) log.remove(0);
        StringBuilder sb = new StringBuilder();
        for (int i = log.size() - 1; i >= 0; i--) {
            sb.append(log.get(i)).append("\n");
        }
        setText(logView, sb.toString().trim());
    }

    private void refreshToggle() {
        boolean running = AssistantService.isRunning();
        toggle.setText(running ? "اقف" : "ابدأ الاستماع");
        toggle.setBackground(rounded(running ? CARD : ACCENT, 16));
        toggle.setTextColor(running ? TEXT : BG);
        if (!running) setText(statusView, hasMic() ? "واقف" : "محتاج إذن المايك");
    }

    // ------------------------------------------------------------------ intents and commands

    private void handleIntent(Intent intent) {
        if (intent == null) return;
        String command = intent.getStringExtra("cmd");
        String path = intent.getStringExtra("cmdFile");
        String asset = intent.getStringExtra("cmdAsset");
        if (path != null) {
            String fromFile = readFile(path);
            if (fromFile != null && !fromFile.trim().isEmpty()) command = fromFile;
        }
        if (asset != null) {
            String fromAsset = readAsset(asset);
            if (fromAsset != null && !fromAsset.trim().isEmpty()) command = fromAsset;
        }
        if (command == null || command.trim().isEmpty()) return;
        send(command.trim());
    }

    private String readAsset(String name) {
        java.io.InputStream in = null;
        try {
            in = getAssets().open(name);
            BufferedReader reader = new BufferedReader(new java.io.InputStreamReader(in, "UTF-8"));
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = reader.readLine()) != null) {
                if (sb.length() > 0) sb.append(' ');
                sb.append(line.trim());
            }
            return sb.toString();
        } catch (Exception e) {
            return null;
        } finally {
            if (in != null) {
                try {
                    in.close();
                } catch (Exception ignored) {
                }
            }
        }
    }

    private String readFile(String path) {
        BufferedReader reader = null;
        try {
            File file = new File(path);
            if (!file.exists()) return null;
            reader = new BufferedReader(new FileReader(file));
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = reader.readLine()) != null) {
                if (sb.length() > 0) sb.append(' ');
                sb.append(line.trim());
            }
            return sb.toString();
        } catch (Exception e) {
            return null;
        } finally {
            if (reader != null) {
                try {
                    reader.close();
                } catch (Exception ignored) {
                }
            }
        }
    }

    private void send(final String text) {
        addLog("أمر: " + text);
        if (!AssistantService.isRunning()) {
            startAssistant();
        }
        main.postDelayed(new Runnable() {
            @Override
            public void run() {
                AssistantService.submit(text);
                refreshToggle();
            }
        }, 900);
    }

    private void startAssistant() {
        Intent i = new Intent(this, AssistantService.class).setAction(AssistantService.ACTION_START);
        if (Build.VERSION.SDK_INT >= 26) startForegroundService(i);
        else startService(i);
    }

    private void stopAssistant() {
        Intent i = new Intent(this, AssistantService.class).setAction(AssistantService.ACTION_STOP);
        startService(i);
    }

    // ------------------------------------------------------------------ permissions

    private boolean hasMic() {
        if (Build.VERSION.SDK_INT < 23) return true;
        return checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
    }

    private void askForPermissions() {
        if (Build.VERSION.SDK_INT < 23) return;
        List<String> need = new ArrayList<>();
        if (!hasMic()) need.add(Manifest.permission.RECORD_AUDIO);
        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) {
            need.add(Manifest.permission.POST_NOTIFICATIONS);
        }
        if (!need.isEmpty()) {
            requestPermissions(need.toArray(new String[0]), REQ_PERMISSIONS);
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode != REQ_PERMISSIONS) return;
        if (hasMic()) {
            startAssistant();
        } else {
            setText(statusView, "من غير إذن المايك مش هقدر أسمعك");
            addLog("لازم توافق على إذن المايك");
        }
        refreshToggle();
    }

    // ------------------------------------------------------------------ service callbacks

    @Override
    public void onStatus(String status) {
        setText(statusView, status);
        refreshToggle();
    }

    @Override
    public void onHeard(String text) {
        setText(heardView, text);
    }

    @Override
    public void onReply(String text) {
        setText(replyView, text);
    }

    @Override
    public void onInfo(String info) {
        addLog(info);
    }
}
