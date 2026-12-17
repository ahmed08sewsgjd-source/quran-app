package com.ahmedsewsy.assistant;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.util.Log;

import java.util.ArrayList;

/**
 * Keeps the microphone open while the app is in use, waits for "يا عز", then does what he asked.
 *
 * <p>Speech recognition on Android is session based: the recogniser hands back one utterance and
 * stops. So the service runs a loop - start listening, get a result or an error, start again - which
 * is what makes it behave like a device that is always listening.</p>
 */
public class AssistantService extends Service implements RecognitionListener {

    private static final String TAG = "AssistantService";

    public static final String ACTION_START = "com.ahmedsewsy.assistant.action.START";
    public static final String ACTION_STOP = "com.ahmedsewsy.assistant.action.STOP";
    public static final String ACTION_TEXT = "com.ahmedsewsy.assistant.action.TEXT";
    public static final String EXTRA_TEXT = "text";
    public static final String ACTION_REMINDER_FIRED = "com.ahmedsewsy.assistant.REMINDER_FIRED";

    private static final int NOTIFICATION_ID = 4711;
    private static final String CHANNEL_RUNNING = "assistant_running";
    private static final int MODE_WAKE = 0;
    private static final int MODE_COMMAND = 1;
    private static final int COMMAND_WINDOW_MS = 9000;

    private static final String HELP_TEXT =
            "أقدر أشغّل القرآن وأوقفه وأكمّله، وأسمعك أي سورة وأي قارئ. "
            + "وأقولك الساعة والتاريخ، وأفكرك بأي حاجة تقولها. "
            + "قول: يا عز، وبعدها أمرك.";

    public interface Listener {
        void onStatus(String status);
        void onHeard(String text);
        void onReply(String text);
        void onInfo(String info);
    }

    private static Listener listener;
    private static AssistantService instance;

    public static void setListener(Listener l) {
        listener = l;
    }

    public static boolean isRunning() {
        return instance != null && instance.running;
    }

    /** Used by the screen (and by the automated test run) to hand in a typed command. */
    public static void submit(String text) {
        AssistantService s = instance;
        if (s != null) s.submitCommand(text);
    }

    private final Handler main = new Handler(Looper.getMainLooper());
    private SpeechRecognizer recognizer;
    private boolean listening;
    private boolean pausedForSpeech;
    private boolean running;
    private int mode = MODE_WAKE;
    private PowerManager.WakeLock wakeLock;
    private Tts tts;
    private Voice voice;
    private QuranPlayer player;
    private boolean greeted;
    private AnswerEngine engine;
    private int lastSurah;
    private String lastReciterKey;

    private final Runnable commandWindow = new Runnable() {
        @Override
        public void run() {
            if (mode == MODE_COMMAND) {
                mode = MODE_WAKE;
                say("مش سامع حاجة. ناديني تاني لما تحتاجني.", null);
            }
        }
    };

    private final Runnable listenAgain = new Runnable() {
        @Override
        public void run() {
            startListening();
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        instance = this;
        createChannel();
        engine = AnswerEngines.create();

        tts = new Tts(this, new Tts.Listener() {
            @Override
            public void onReady(boolean arabicAvailable) {
                info(arabicAvailable
                        ? "الصوت العربي جاهز"
                        : "مفيش صوت عربي على الجهاز، الرد هيتكتب على الشاشة");
            }
        });
        tts.init();
        voice = new Voice(this);

        player = new QuranPlayer(this, new QuranPlayer.Listener() {
            @Override
            public void onPlaying(int surah, String reciterName, String url) {
                lastSurah = surah;
                setStatus("بيشغّل " + Surahs.nameOf(surah) + " - " + reciterName);
                info("شغّال: " + Surahs.nameOf(surah) + " بصوت " + reciterName);
            }

            @Override
            public void onPaused(int surah) {
                setStatus("موقوف على " + Surahs.nameOf(surah));
                info("وقفت على " + Surahs.nameOf(surah));
            }

            @Override
            public void onStopped() {
                info("القرآن وقف");
            }

            @Override
            public void onError(String message) {
                info(message);
                sayLine("20_quran_error", "مش قادر أجيب الصوت، يمكن النت واقف", null);
            }
        });

        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (pm != null) {
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "assistant:listening");
            wakeLock.setReferenceCounted(false);
        }
        Log.i(TAG, "service created");
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        goForeground();
        String action = intent == null ? ACTION_START : intent.getAction();
        if (ACTION_STOP.equals(action)) {
            stopEverything();
            return START_NOT_STICKY;
        }
        if (!running) startRunning();
        if (ACTION_TEXT.equals(action) && intent != null) {
            String text = intent.getStringExtra(EXTRA_TEXT);
            if (text != null && !text.trim().isEmpty()) submitCommand(text.trim());
        }
        return START_STICKY;
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onDestroy() {
        Log.i(TAG, "service destroyed");
        running = false;
        stopListening();
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        if (voice != null) voice.stop();
        if (tts != null) tts.shutdown();
        instance = null;
        super.onDestroy();
    }

    // ------------------------------------------------------------ lifecycle

    private void startRunning() {
        running = true;
        mode = MODE_WAKE;
        if (wakeLock != null && !wakeLock.isHeld()) wakeLock.acquire();
        if (!hasMicPermission()) {
            setStatus("محتاج إذن المايك");
            info("التطبيق مش هيقدر يسمع من غير إذن المايك");
            sayLine("17_need_mic", "محتاج إذن المايك عشان أسمعك", null);
            return;
        }
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            setStatus("مفيش محرك تعرف صوتي على الجهاز");
            info("ثبّت تطبيق Google أو محرك تعرف صوتي عربي");
            sayLine("18_no_recognizer", "مفيش محرك تعرّف صوتي عربي على الموبايل", null);
            return;
        }
        startListening();
        if (!greeted) {
            greeted = true;
            sayLine("01_greeting", "أهلاً يا عز الدين، أنا سامعك", null);
        }
    }

    private void stopEverything() {
        running = false;
        mode = MODE_WAKE;
        stopListening();
        if (tts != null) tts.stop();
        if (voice != null) voice.stop();
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        setStatus("واقف");
        info("الاستماع وقف");
        stopForeground(true);
        stopSelf();
    }

    private boolean hasMicPermission() {
        if (Build.VERSION.SDK_INT < 23) return true;
        return checkSelfPermission(android.Manifest.permission.RECORD_AUDIO)
                == PackageManager.PERMISSION_GRANTED;
    }

    // ------------------------------------------------------------ recognition

    private void startListening() {
        if (!running || pausedForSpeech) return;
        if (!hasMicPermission()) {
            setStatus("محتاج إذن المايك");
            return;
        }
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            setStatus("مفيش محرك تعرف صوتي على الجهاز");
            return;
        }
        if (recognizer == null) {
            recognizer = SpeechRecognizer.createSpeechRecognizer(this);
            recognizer.setRecognitionListener(this);
        }
        try {
            Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "ar-EG");
            i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, "ar-EG");
            i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
            i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3);
            i.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getPackageName());
            i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1200);
            i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 1200);
            recognizer.startListening(i);
            listening = true;
            setStatus(mode == MODE_COMMAND ? "سامعك، قول" : "بستنى «يا عز»");
        } catch (Exception e) {
            Log.w(TAG, "startListening failed", e);
            listening = false;
            restartSoon(1500);
        }
    }

    private void stopListening() {
        listening = false;
        if (recognizer != null) {
            try {
                recognizer.cancel();
            } catch (Exception ignored) {
            }
        }
    }

    private void restartSoon(int delayMs) {
        if (!running || pausedForSpeech) return;
        main.removeCallbacks(listenAgain);
        main.postDelayed(listenAgain, delayMs);
    }

    @Override
    public void onReadyForSpeech(Bundle params) {
        setStatus(mode == MODE_COMMAND ? "سامعك، قول" : "بسمع");
    }

    @Override
    public void onBeginningOfSpeech() {
    }

    @Override
    public void onRmsChanged(float rmsdB) {
    }

    @Override
    public void onBufferReceived(byte[] buffer) {
    }

    @Override
    public void onEndOfSpeech() {
    }

    @Override
    public void onError(int error) {
        listening = false;
        if (!running) return;
        int delay;
        switch (error) {
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS:
                setStatus("محتاج إذن المايك");
                running = false;
                return;
            case SpeechRecognizer.ERROR_NO_MATCH:
            case SpeechRecognizer.ERROR_SPEECH_TIMEOUT:
                delay = 250;
                break;
            case SpeechRecognizer.ERROR_RECOGNIZER_BUSY:
                delay = 900;
                break;
            case SpeechRecognizer.ERROR_NETWORK:
            case SpeechRecognizer.ERROR_NETWORK_TIMEOUT:
                delay = 2500;
                break;
            case SpeechRecognizer.ERROR_CLIENT:
                delay = 700;
                break;
            default:
                delay = 800;
        }
        Log.d(TAG, "recogniser error " + error + ", retry in " + delay);
        restartSoon(delay);
    }

    @Override
    public void onResults(Bundle results) {
        listening = false;
        ArrayList<String> list = results == null
                ? null : results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        String best = list != null && !list.isEmpty() ? list.get(0) : null;
        if (best != null) handleText(best, true);
        restartSoon(200);
    }

    @Override
    public void onPartialResults(Bundle partialResults) {
        ArrayList<String> list = partialResults == null
                ? null : partialResults.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        if (list != null && !list.isEmpty()) handleText(list.get(0), false);
    }

    @Override
    public void onEvent(int eventType, Bundle params) {
    }

    // ------------------------------------------------------------ understanding

    private void handleText(String text, boolean isFinal) {
        if (text == null || text.trim().isEmpty()) return;
        if (!isFinal) {
            if (mode == MODE_WAKE && WakeWord.contains(text)) {
                mode = MODE_COMMAND;
                acknowledge(null);
            }
            return;
        }
        onHeard(text);
        if (mode == MODE_WAKE) {
            if (WakeWord.contains(text)) {
                final String rest = WakeWord.strip(text);
                mode = MODE_COMMAND;
                acknowledge(new Runnable() {
                    @Override
                    public void run() {
                        if (rest != null && rest.length() >= 3) {
                            main.removeCallbacks(commandWindow);
                            mode = MODE_WAKE;
                            final Command c = CommandParser.parse(rest, System.currentTimeMillis());
                            main.postDelayed(new Runnable() {
                                @Override
                                public void run() {
                                    execute(c);
                                }
                            }, 150);
                        } else {
                            sayLine("03_prompt", "أوامرك", null);
                        }
                    }
                });
                return;
            }
            if (player.isActive()) {
                Command c = CommandParser.parse(text, System.currentTimeMillis());
                if (c.type == Command.Type.PAUSE || c.type == Command.Type.RESUME) execute(c);
            }
            return;
        }
        main.removeCallbacks(commandWindow);
        mode = MODE_WAKE;
        final Command c = CommandParser.parse(text, System.currentTimeMillis());
        main.postDelayed(new Runnable() {
            @Override
            public void run() {
                execute(c);
            }
        }, 150);
    }

    /** The instant acknowledgement when he calls my name, before anything is worked out. */
    private void acknowledge(final Runnable then) {
        setStatus("سامعك");
        pausedForSpeech = true;
        stopListening();
        main.removeCallbacks(commandWindow);
        final Runnable next = new Runnable() {
            @Override
            public void run() {
                pausedForSpeech = false;
                mode = MODE_COMMAND;
                main.removeCallbacks(commandWindow);
                main.postDelayed(commandWindow, COMMAND_WINDOW_MS);
                if (then != null) then.run();
                restartSoon(80);
            }
        };
        if (!voice.play("02_ack", next)) {
            tts.speak("سامعك", next);
        }
    }

    /** A command that did not come from the microphone. */
    public void submitCommand(final String text) {
        main.post(new Runnable() {
            @Override
            public void run() {
                onHeard(text);
                main.removeCallbacks(commandWindow);
                mode = MODE_WAKE;
                execute(CommandParser.parse(text, System.currentTimeMillis()));
            }
        });
    }

    private void execute(Command c) {
        Log.i(TAG, "command " + c + " raw=" + c.raw);
        info("أمر: " + c.raw);
        switch (c.type) {
            case PLAY_QURAN:
                playQuran(c);
                break;
            case PAUSE:
                doPause();
                break;
            case RESUME:
                doResume();
                break;
            case STOP:
                player.stop();
                sayLine("08_quran_stopped", "قفلت القرآن", null);
                break;
            case TIME:
                say(TimeAnswer.time(System.currentTimeMillis()), null);
                break;
            case DATE:
                say(TimeAnswer.date(System.currentTimeMillis()), null);
                break;
            case REMINDER:
                doReminder(c);
                break;
            case QUESTION:
                doQuestion(c.question == null ? c.raw : c.question);
                break;
            case GREETING:
                sayLine("03_prompt", "أوامرك", null);
                break;
            case HELP:
                sayLine("14_help", HELP_TEXT, null);
                break;
            default:
                sayLine("15_not_understood", "مش سامعك كويس. قول تاني", null);
        }
    }

    private void playQuran(Command c) {
        Reciters.Reciter r = c.reciterKey != null
                ? Reciters.byKey(c.reciterKey)
                : Reciters.byKey(lastReciterKey == null ? Reciters.defaultReciter().key : lastReciterKey);
        int surah = c.surahNumber > 0 ? c.surahNumber : (lastSurah > 0 ? lastSurah : 1);
        lastReciterKey = r.key;
        lastSurah = surah;
        final String reciterKey = r.key;
        final int surahNumber = surah;
        if (c.surahNumber > 0) {
            setReply("هشغّل سورة " + Surahs.nameOf(surah) + " بصوت " + r.name);
            player.play(reciterKey, surahNumber);
        } else {
            sayLine("05_quran_start", "هشغّل القرآن", new Runnable() {
                @Override
                public void run() {
                    player.play(reciterKey, surahNumber);
                }
            });
        }
    }

    private void doPause() {
        if (player.pause()) sayLine("06_quran_paused", "وقفت. قول كمّل لما تحب تكمل", null);
        else sayLine("09_nothing_playing", "مفيش حاجة شغالة دلوقتي", null);
    }

    private void doResume() {
        if (player.resume()) sayLine("07_quran_resumed", "كمّلت", null);
        else if (player.isActive()) sayLine("07_quran_resumed", "شغال أصلاً", null);
        else sayLine("10_nothing_paused", "مفيش حاجة موقوفة. قول شغّل قرآن", null);
    }

    private void doReminder(Command c) {
        long now = System.currentTimeMillis();
        if (c.reminderAtMillis <= now) {
            sayLine("12_reminder_unknown",
                    "مش فاهم الميعاد. قول مثلاً: فكرني بعد عشر دقايق أشرب مية", null);
            return;
        }
        Reminder r = ReminderStore.add(this, c.reminderAtMillis, c.reminderText);
        ReminderScheduler.schedule(this, r);
        info("تذكير متسجل: " + r.text);
        sayLineThen("11_reminder_set", "تمام، هفكرك",
                TimeAnswer.reminderAt(r.at, now) + ": " + r.text, null);
    }

    private void doQuestion(String question) {
        engine.ask(question, new AnswerEngine.Callback() {
            @Override
            public void onAnswer(String answer) {
                say(answer, null);
            }

            @Override
            public void onUnavailable(String reason) {
                Log.i(TAG, "no answer available: " + reason);
                sayLine("04_no_answer", NotConfiguredAnswerEngine.SPOKEN, null);
            }
        });
    }

    /** A fixed sentence: his recording when it is bundled, the phone's voice when it is not. */
    private void sayLine(final String key, final String fallback, final Runnable after) {
        setReply(fallback);
        pausedForSpeech = true;
        stopListening();
        final Runnable next = new Runnable() {
            @Override
            public void run() {
                pausedForSpeech = false;
                if (after != null) after.run();
                restartSoon(300);
            }
        };
        if (!voice.play(key, next)) {
            tts.speak(fallback, next);
        }
    }

    /** A fixed sentence followed by something only the phone can say, like a time. */
    private void sayLineThen(final String key, final String fallback, final String dynamic,
                             final Runnable after) {
        sayLine(key, fallback, new Runnable() {
            @Override
            public void run() {
                if (dynamic == null || dynamic.isEmpty()) {
                    if (after != null) after.run();
                    return;
                }
                pausedForSpeech = true;
                stopListening();
                setReply(dynamic);
                tts.speak(dynamic, new Runnable() {
                    @Override
                    public void run() {
                        pausedForSpeech = false;
                        if (after != null) after.run();
                        restartSoon(300);
                    }
                });
            }
        });
    }

    private void say(String text, Runnable after) {
        setReply(text);
        pausedForSpeech = true;
        stopListening();
        final Runnable next = after;
        tts.speak(text, new Runnable() {
            @Override
            public void run() {
                pausedForSpeech = false;
                if (next != null) next.run();
                restartSoon(300);
            }
        });
    }

    // ------------------------------------------------------------ talking to the screen

    private void setStatus(String status) {
        Log.i(TAG, "status: " + status);
        Listener l = listener;
        if (l != null) l.onStatus(status);
    }

    private void onHeard(String text) {
        Log.i(TAG, "heard: " + text);
        Listener l = listener;
        if (l != null) l.onHeard(text);
    }

    private void setReply(String text) {
        Listener l = listener;
        if (l != null) l.onReply(text);
    }

    private void info(String text) {
        Log.i(TAG, "info: " + text);
        Listener l = listener;
        if (l != null) l.onInfo(text);
    }

    // ------------------------------------------------------------ foreground notification

    private void createChannel() {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL_RUNNING, "المساعد شغال",
                NotificationManager.IMPORTANCE_LOW);
        ch.setDescription("بيبان طول ما المساعد سامع");
        nm.createNotificationChannel(ch);
    }

    private Notification buildNotification() {
        Intent open = new Intent(this, MainActivity.class);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent content = PendingIntent.getActivity(this, 1, open, flags);
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            b = new Notification.Builder(this, CHANNEL_RUNNING);
        } else {
            b = new Notification.Builder(this);
            b.setPriority(Notification.PRIORITY_LOW);
        }
        return b.setSmallIcon(android.R.drawable.ic_btn_speak_now)
                .setContentTitle("المساعد سامع")
                .setContentText("قول «يا عز» وبعدها أمرك")
                .setOngoing(true)
                .setContentIntent(content)
                .build();
    }

    private void goForeground() {
        Notification n = buildNotification();
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                startForeground(NOTIFICATION_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
            } else {
                startForeground(NOTIFICATION_ID, n);
            }
        } catch (Exception e) {
            Log.w(TAG, "foreground with microphone type failed", e);
            try {
                startForeground(NOTIFICATION_ID, n);
            } catch (Exception e2) {
                Log.w(TAG, "foreground failed", e2);
            }
        }
    }
}
