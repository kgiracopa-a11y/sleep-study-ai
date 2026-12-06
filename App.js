import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  SafeAreaView,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Alert,
  Platform,
  ActivityIndicator,
  KeyboardAvoidingView,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { initializeApp, getApps } from "firebase/app";
import {
  getAuth,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from "firebase/auth";
import { getFirestore, doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";

/*
 * SLEEP & STUDY AI
 * - Local mode works without Firebase.
 * - Firebase credentials must be supplied through EXPO_PUBLIC_FIREBASE_*.
 * - AI calls go to your own secure backend (EXPO_PUBLIC_AI_ENDPOINT).
 *   Never put an AI provider secret/API key in this mobile app.
 */

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY || "",
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN || "",
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || "",
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET || "",
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "",
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID || "",
};

const firebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
  firebaseConfig.authDomain &&
  firebaseConfig.projectId &&
  firebaseConfig.appId
);

let auth = null;
let db = null;

if (firebaseConfigured) {
  const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);
}

const LOCAL_KEY = "sleep-study-ai-v2";
const REMINDER_IDS_KEY = "sleep-study-ai-reminder-ids-v1";
const MAX_CHAT_MESSAGES = 100;

const C = {
  navy: "#172554",
  blue: "#5276D8",
  lavender: "#EEF0FF",
  bg: "#F6F7FB",
  ink: "#20263A",
  muted: "#697386",
  white: "#FFFFFF",
  green: "#25845A",
  red: "#B54747",
};

const DEFAULT_PROFILE = { name: "", university: "", career: "", semester: "" };
const DEFAULT_CHAT = [
  {
    role: "assistant",
    text: "Â¡Hola! Soy tu asistente integral. Puedo ayudarte a organizar tus estudios y desarrollar hÃ¡bitos saludables de descanso. Â¿QuÃ© te gustarÃ­a trabajar hoy?",
  },
];

function makeInitialData() {
  return {
    profile: { ...DEFAULT_PROFILE },
    sleep: [],
    tasks: [],
    mood: "Bien",
    stress: "Moderado",
    chat: [...DEFAULT_CHAT],
    reminderStudy: "16:00",
    reminderSleep: "22:00",
  };
}

function normalizeData(raw, displayName = "") {
  const d = raw && typeof raw === "object" ? raw : {};
  const profile = d.profile && typeof d.profile === "object" ? d.profile : {};
  return {
    profile: {
      name: String(profile.name || displayName || ""),
      university: String(profile.university || ""),
      career: String(profile.career || ""),
      semester: String(profile.semester || ""),
    },
    sleep: Array.isArray(d.sleep) ? d.sleep : [],
    tasks: Array.isArray(d.tasks) ? d.tasks : [],
    mood: typeof d.mood === "string" ? d.mood : "Bien",
    stress: typeof d.stress === "string" ? d.stress : "Moderado",
    chat: Array.isArray(d.chat) && d.chat.length
      ? d.chat.slice(-MAX_CHAT_MESSAGES)
      : [...DEFAULT_CHAT],
    reminderStudy: typeof d.reminderStudy === "string" ? d.reminderStudy : "16:00",
    reminderSleep: typeof d.reminderSleep === "string" ? d.reminderSleep : "22:00",
  };
}

function Card({ children, style }) {
  return <View style={[s.card, style]}>{children}</View>;
}

function Button({ title, onPress, secondary = false, disabled = false }) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[
        s.button,
        secondary && s.buttonSecondary,
        disabled && { opacity: 0.5 },
      ]}
    >
      <Text style={[s.buttonText, secondary && { color: C.navy }]}>{title}</Text>
    </TouchableOpacity>
  );
}

function Input({
  label,
  value,
  onChangeText,
  placeholder,
  secureTextEntry = false,
  keyboardType = "default",
  autoCapitalize = "sentences",
  multiline = false,
}) {
  return (
    <View style={{ marginBottom: 12 }}>
      {!!label && <Text style={s.label}>{label}</Text>}
      <TextInput
        style={[s.input, multiline && { minHeight: 44, maxHeight: 110, textAlignVertical: "top" }]}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        secureTextEntry={secureTextEntry}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
        multiline={multiline}
      />
    </View>
  );
}

function ChipGroup({ items, value, onChange }) {
  return (
    <View style={s.chips}>
      {items.map((item) => (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityState={{ selected: value === item }}
          key={item}
          onPress={() => onChange(item)}
          style={[s.chip, value === item && s.chipSelected]}
        >
          <Text style={[s.chipText, value === item && s.chipTextSelected]}>
            {item}
          </Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

function Header() {
  return (
    <View style={s.header}>
      <View>
        <Text style={s.brand}>SLEEP & STUDY AI</Text>
        <Text style={s.tagline}>Duerme mejor. Estudia mejor. Vive mejor.</Text>
      </View>
      <View style={s.logo}>
        <Text style={{ color: "white", fontSize: 19 }}>âœ¦</Text>
      </View>
    </View>
  );
}

function HomeScreen({ profile, avgSleep, pending, mood, setMood, stress, setStress, goToSettings }) {
  return (
    <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      <Text style={s.greeting}>Hola{profile.name ? `, ${profile.name}` : ""} ðŸ‘‹</Text>
      <Text style={s.sub}>Un espacio para cuidar tu descanso y avanzar en tus estudios.</Text>
      <View style={s.metrics}>
        <Card style={{ flex: 1 }}>
          <Text style={s.metricIcon}>ðŸŒ™</Text>
          <Text style={s.metricValue}>{avgSleep}{avgSleep !== "â€”" ? " h" : ""}</Text>
          <Text style={s.metricLabel}>Promedio de sueÃ±o registrado</Text>
        </Card>
        <Card style={{ flex: 1 }}>
          <Text style={s.metricIcon}>ðŸ“š</Text>
          <Text style={s.metricValue}>{pending}</Text>
          <Text style={s.metricLabel}>Tareas pendientes</Text>
        </Card>
      </View>
      <Card>
        <Text style={s.cardTitle}>Â¿CÃ³mo te sientes hoy?</Text>
        <Text style={s.label}>Estado de Ã¡nimo</Text>
        <ChipGroup items={["Muy bien", "Bien", "Regular", "Mal"]} value={mood} onChange={setMood} />
        <Text style={s.label}>Nivel de estrÃ©s percibido</Text>
        <ChipGroup items={["Bajo", "Moderado", "Alto"]} value={stress} onChange={setStress} />
      </Card>
      <Card>
        <Text style={s.cardTitle}>Consejo para hoy âœ¨</Text>
        <Text style={s.body}>Elige una prioridad acadÃ©mica, estudia con pausas y procura mantener un horario regular de descanso.</Text>
      </Card>
      <Button title="Configurar notificaciones" onPress={goToSettings} />
    </ScrollView>
  );
}

function SleepScreen({ sleep, sleepHours, setSleepHours, sleepQuality, setSleepQuality, addSleep, deleteSleep }) {
  return (
    <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      <Text style={s.pageTitle}>Mi sueÃ±o ðŸŒ™</Text>
      <Text style={s.sub}>Registra tus horas y la calidad percibida del descanso.</Text>
      <Card>
        <Input label="Horas dormidas" value={sleepHours} onChangeText={setSleepHours} placeholder="Ej. 7.5" keyboardType="decimal-pad" />
        <Text style={s.label}>Calidad percibida</Text>
        <ChipGroup items={["Buena", "Regular", "Mala"]} value={sleepQuality} onChange={setSleepQuality} />
        <Button title="Guardar registro" onPress={addSleep} />
      </Card>
      <Text style={s.sectionTitle}>Historial de descanso</Text>
      {sleep.length === 0 ? (
        <Card><Text style={s.body}>TodavÃ­a no tienes registros.</Text></Card>
      ) : sleep.map((item) => (
        <Card key={item.id}>
          <View style={s.rowBetween}>
            <Text style={s.cardTitle}>{item.date}</Text>
            <Text style={s.pill}>{item.hours} h</Text>
          </View>
          <Text style={s.body}>Calidad: {item.quality}</Text>
          <TouchableOpacity onPress={() => deleteSleep(item.id)} style={s.deleteAction}>
            <Text style={s.deleteText}>Eliminar registro</Text>
          </TouchableOpacity>
        </Card>
      ))}
      <Text style={s.note}>Como orientaciÃ³n general, la mayorÃ­a de los adultos necesita al menos 7 horas de sueÃ±o por noche. Esta aplicaciÃ³n no mide fases del sueÃ±o ni diagnostica trastornos.</Text>
    </ScrollView>
  );
}

function StudyScreen({ tasks, taskTitle, setTaskTitle, taskDate, setTaskDate, addTask, toggleTask, deleteTask }) {
  return (
    <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      <Text style={s.pageTitle}>Mi estudio ðŸ“š</Text>
      <Text style={s.sub}>Organiza tus tareas y visualiza tu avance.</Text>
      <Card>
        <Input label="Tarea o tema" value={taskTitle} onChangeText={setTaskTitle} placeholder="Ej. Repasar anatomÃ­a" />
        <Input label="Fecha lÃ­mite (opcional)" value={taskDate} onChangeText={setTaskDate} placeholder="Ej. 15/12/2026" />
        <Button title="AÃ±adir tarea" onPress={addTask} />
      </Card>
      <Text style={s.sectionTitle}>Mis tareas</Text>
      {tasks.length === 0 ? (
        <Card><Text style={s.body}>AÃºn no has aÃ±adido tareas.</Text></Card>
      ) : tasks.map((task) => (
        <Card key={task.id}>
          <View style={s.rowBetween}>
            <TouchableOpacity style={{ flex: 1 }} onPress={() => toggleTask(task.id)} accessibilityRole="button">
              <Text style={[s.body, task.done && s.done]}>{task.done ? "âœ“  " : "â—‹  "}{task.title}</Text>
              {!!task.due && <Text style={s.muted}>Fecha lÃ­mite: {task.due}</Text>}
              <Text style={s.muted}>{task.done ? "Hecha Â· Toca para reabrir" : "Pendiente Â· Toca para completar"}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => deleteTask(task.id)} style={s.deleteAction}>
              <Text style={s.deleteText}>Eliminar</Text>
            </TouchableOpacity>
          </View>
        </Card>
      ))}
      <Text style={s.note}>TÃ©cnicas Ãºtiles: recuerdo activo, repeticiÃ³n espaciada y pausas regulares.</Text>
    </ScrollView>
  );
}

function AssistantScreen({ chat, message, setMessage, askAssistant, aiBusy, aiEndpoint }) {
  return (
    <KeyboardAvoidingView style={[s.content, { flex: 1 }]} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Text style={s.pageTitle}>Asistente integral âœ¨</Text>
      <Text style={s.sub}>Apoyo para estudio, descanso y bienestar.</Text>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 10 }} keyboardShouldPersistTaps="handled">
        {chat.map((item, index) => (
          <View key={`${index}-${item.role}`} style={[s.bubble, item.role === "user" ? s.userBubble : s.aiBubble]}>
            <Text style={s.body}>{item.text}</Text>
          </View>
        ))}
        {aiBusy && <View style={[s.bubble, s.aiBubble]}><ActivityIndicator color={C.blue} /></View>}
      </ScrollView>
      <View style={s.composer}>
        <TextInput
          style={[s.input, { flex: 1, marginBottom: 0, maxHeight: 100 }]}
          value={message}
          onChangeText={setMessage}
          placeholder="Escribe tu consulta..."
          multiline
          returnKeyType="send"
          onSubmitEditing={askAssistant}
        />
        <TouchableOpacity disabled={aiBusy || !message.trim()} style={[s.send, (aiBusy || !message.trim()) && { opacity: 0.5 }]} onPress={askAssistant}>
          <Text style={{ color: "white", fontWeight: "700" }}>Enviar</Text>
        </TouchableOpacity>
      </View>
      {!aiEndpoint && <Text style={s.note}>Modo demostraciÃ³n. Para respuestas generativas configura un backend seguro de IA (ver configuraciÃ³n del proyecto).</Text>}
    </KeyboardAvoidingView>
  );
}

function ProfileScreen({ profile, setProfile, user, logout, cloudEnabled }) {
  return (
    <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      <Text style={s.pageTitle}>Mi perfil ðŸ‘¤</Text>
      <Card>
        <Input label="Nombre" value={profile.name} onChangeText={(v) => setProfile((p) => ({ ...p, name: v }))} placeholder="Tu nombre" />
        <Input label="Universidad" value={profile.university} onChangeText={(v) => setProfile((p) => ({ ...p, university: v }))} placeholder="Tu universidad" />
        <Input label="Carrera" value={profile.career} onChangeText={(v) => setProfile((p) => ({ ...p, career: v }))} placeholder="Tu carrera" />
        <Input label="Semestre o aÃ±o (opcional)" value={profile.semester} onChangeText={(v) => setProfile((p) => ({ ...p, semester: v }))} placeholder="Ej. 3er semestre" />
        <Text style={s.note}>{cloudEnabled ? "Tu perfil y registros se sincronizan con tu cuenta." : "Modo local: la informaciÃ³n se guarda en este dispositivo. Configura Firebase para cuentas y sincronizaciÃ³n en la nube."}</Text>
        {!!user && <Text style={s.note}>Cuenta: {user.email}</Text>}
        {!!user && <Button title="Cerrar sesiÃ³n" secondary onPress={logout} />}
      </Card>
      <Card>
        <Text style={s.cardTitle}>Privacidad</Text>
        <Text style={s.body}>Registra solo informaciÃ³n necesaria. No incluyas datos mÃ©dicos sensibles. Configura reglas de acceso en Firebase antes de publicar la aplicaciÃ³n.</Text>
      </Card>
    </ScrollView>
  );
}

function SettingsScreen({ reminderStudy, setReminderStudy, reminderSleep, setReminderSleep, scheduleReminders, aiEndpoint }) {
  return (
    <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      <Text style={s.pageTitle}>Notificaciones âš™ï¸</Text>
      <Text style={s.sub}>Configura recordatorios diarios en tu telÃ©fono.</Text>
      <Card>
        <Input label="Recordatorio de estudio (HH:MM)" value={reminderStudy} onChangeText={setReminderStudy} placeholder="16:00" />
        <Input label="Recordatorio para descansar (HH:MM)" value={reminderSleep} onChangeText={setReminderSleep} placeholder="22:00" />
        <Button title="Guardar y activar recordatorios" onPress={scheduleReminders} />
        <Text style={s.note}>Los avisos son recordatorios generales. Puedes volver a programarlos desde esta pantalla.</Text>
      </Card>
      <Card>
        <Text style={s.cardTitle}>Servicio de IA</Text>
        <Text style={s.body}>{aiEndpoint ? "Hay un endpoint de backend configurado." : "El asistente estÃ¡ en modo demostraciÃ³n hasta que se configure un endpoint backend seguro."}</Text>
        <Text style={s.note}>No guardes claves privadas de proveedores de IA dentro de la aplicaciÃ³n mÃ³vil.</Text>
      </Card>
    </ScrollView>
  );
}

function AuthScreen({ authMode, setAuthMode, email, setEmail, password, setPassword, authName, setAuthName, busy, handleAuth }) {
  return (
    <SafeAreaView style={s.safe}>
      <View style={s.authWrap}>
        <Text style={s.authBrand}>SLEEP & STUDY AI</Text>
        <Text style={s.authSubtitle}>Tu bienestar, tu aprendizaje</Text>
        <Card>
          <Text style={s.pageTitle}>{authMode === "login" ? "Bienvenido" : "Crear cuenta"}</Text>
          {authMode === "register" && <Input label="Nombre" value={authName} onChangeText={setAuthName} placeholder="Tu nombre" />}
          <Input label="Correo electrÃ³nico" value={email} onChangeText={setEmail} placeholder="correo@ejemplo.com" keyboardType="email-address" autoCapitalize="none" />
          <Input label="ContraseÃ±a (mÃ­nimo 6 caracteres)" value={password} onChangeText={setPassword} placeholder="ContraseÃ±a" secureTextEntry />
          <Button title={busy ? "Procesando..." : authMode === "login" ? "Iniciar sesiÃ³n" : "Crear cuenta"} onPress={handleAuth} disabled={busy} />
          <Button title={authMode === "login" ? "No tengo cuenta Â· Registrarme" : "Ya tengo cuenta Â· Iniciar sesiÃ³n"} secondary onPress={() => setAuthMode(authMode === "login" ? "register" : "login")} disabled={busy} />
        </Card>
        <Text style={s.note}>Al continuar, aceptas utilizar la aplicaciÃ³n como herramienta educativa de bienestar. No sustituye atenciÃ³n mÃ©dica ni psicolÃ³gica.</Text>
      </View>
    </SafeAreaView>
  );
}

export default function App() {
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(!firebaseConfigured);
  const [hydrated, setHydrated] = useState(false);
  const [authMode, setAuthMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authName, setAuthName] = useState("");
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState("Inicio");

  const [profile, setProfile] = useState({ ...DEFAULT_PROFILE });
  const [sleep, setSleep] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [mood, setMood] = useState("Bien");
  const [stress, setStress] = useState("Moderado");
  const [sleepHours, setSleepHours] = useState("7.5");
  const [sleepQuality, setSleepQuality] = useState("Buena");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDate, setTaskDate] = useState("");
  const [message, setMessage] = useState("");
  const [chat, setChat] = useState([...DEFAULT_CHAT]);
  const [reminderStudy, setReminderStudy] = useState("16:00");
  const [reminderSleep, setReminderSleep] = useState("22:00");
  const [aiBusy, setAiBusy] = useState(false);
  const [loadingData, setLoadingData] = useState(false);

  const aiEndpoint = process.env.EXPO_PUBLIC_AI_ENDPOINT || "";
  const saveTimer = useRef(null);
  const authGeneration = useRef(0);

  const avgSleep = useMemo(() => {
    if (!sleep.length) return "â€”";
    const average = sleep.reduce((sum, item) => sum + Number(item.hours || 0), 0) / sleep.length;
    return Number.isFinite(average) ? average.toFixed(1) : "â€”";
  }, [sleep]);

  const pending = useMemo(() => tasks.filter((task) => !task.done).length, [tasks]);

  const applyData = useCallback((raw, displayName = "") => {
    const data = normalizeData(raw, displayName);
    setProfile(data.profile);
    setSleep(data.sleep);
    setTasks(data.tasks);
    setMood(data.mood);
    setStress(data.stress);
    setChat(data.chat);
    setReminderStudy(data.reminderStudy);
    setReminderSleep(data.reminderSleep);
  }, []);

  // Load exactly once in local mode, or load each authenticated user's cloud document.
  useEffect(() => {
    let active = true;

    if (!firebaseConfigured) {
      (async () => {
        try {
          const raw = await AsyncStorage.getItem(LOCAL_KEY);
          if (!active) return;
          applyData(raw ? JSON.parse(raw) : makeInitialData());
        } catch (error) {
          console.warn("No se pudieron cargar los datos locales:", error);
          if (active) applyData(makeInitialData());
        } finally {
          if (active) {
            setHydrated(true);
            setAuthReady(true);
          }
        }
      })();
      return () => { active = false; };
    }

    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      const generation = ++authGeneration.current;
      setUser(nextUser);
      setHydrated(false);
      setLoadingData(Boolean(nextUser));

      if (!nextUser) {
        applyData(makeInitialData());
        setLoadingData(false);
        setHydrated(true);
        setAuthReady(true);
        return;
      }

      try {
        const snapshot = await getDoc(doc(db, "users", nextUser.uid));
        if (!active || generation !== authGeneration.current) return;

        if (snapshot.exists()) {
          applyData(snapshot.data(), nextUser.displayName || "");
        } else {
          const initial = makeInitialData();
          initial.profile.name = nextUser.displayName || "";
          applyData(initial, nextUser.displayName || "");
          await setDoc(doc(db, "users", nextUser.uid), {
            ...initial,
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        console.error("Error cargando Firebase:", error);
        if (active && generation === authGeneration.current) {
          Alert.alert("No se pudo cargar", "Comprueba tu conexiÃ³n e intÃ©ntalo nuevamente.");
          applyData(makeInitialData(), nextUser.displayName || "");
        }
      } finally {
        if (active && generation === authGeneration.current) {
          setLoadingData(false);
          setHydrated(true);
          setAuthReady(true);
        }
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [applyData]);

  // Persist only after hydration. A short debounce avoids writing on every keystroke.
  useEffect(() => {
    if (!hydrated) return undefined;

    const data = {
      profile,
      sleep,
      tasks,
      mood,
      stress,
      chat: chat.slice(-MAX_CHAT_MESSAGES),
      reminderStudy,
      reminderSleep,
    };

    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      try {
        if (firebaseConfigured && user) {
          await setDoc(doc(db, "users", user.uid), {
            ...data,
            updatedAt: serverTimestamp(),
          }, { merge: true });
        } else if (!firebaseConfigured) {
          await AsyncStorage.setItem(LOCAL_KEY, JSON.stringify(data));
        }
      } catch (error) {
        console.warn("No se pudieron guardar los datos:", error);
      }
    }, 450);

    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [profile, sleep, tasks, mood, stress, chat, reminderStudy, reminderSleep, user, hydrated]);

  useEffect(() => () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
  }, []);

  async function handleAuth() {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      Alert.alert("Revisa tus datos", "Introduce un correo electrÃ³nico vÃ¡lido.");
      return;
    }
    if (password.length < 6) {
      Alert.alert("Revisa tus datos", "La contraseÃ±a debe tener al menos 6 caracteres.");
      return;
    }
    if (!firebaseConfigured) {
      Alert.alert("Modo local", "Firebase no estÃ¡ configurado. Puedes utilizar la aplicaciÃ³n en este dispositivo sin crear una cuenta.");
      return;
    }

    setBusy(true);
    try {
      if (authMode === "register") {
        const credential = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        const cleanName = authName.trim();
        if (cleanName) {
          await updateProfile(credential.user, { displayName: cleanName });
          setProfile((current) => ({ ...current, name: cleanName }));
        }
      } else {
        await signInWithEmailAndPassword(auth, cleanEmail, password);
      }
      setPassword("");
    } catch (error) {
      Alert.alert("No se pudo acceder", friendlyAuthError(error.code));
    } finally {
      setBusy(false);
    }
  }

  function friendlyAuthError(code) {
    const messages = {
      "auth/email-already-in-use": "Ese correo ya estÃ¡ registrado.",
      "auth/invalid-email": "El correo no es vÃ¡lido.",
      "auth/weak-password": "La contraseÃ±a es demasiado dÃ©bil.",
      "auth/invalid-credential": "Correo o contraseÃ±a incorrectos.",
      "auth/user-not-found": "No existe una cuenta con ese correo.",
      "auth/wrong-password": "ContraseÃ±a incorrecta.",
      "auth/network-request-failed": "No se pudo conectar. Comprueba tu conexiÃ³n.",
      "auth/too-many-requests": "Hubo demasiados intentos. Espera un momento e intÃ©ntalo de nuevo.",
    };
    return messages[code] || "OcurriÃ³ un error. Comprueba tu conexiÃ³n y los datos.";
  }

  async function logout() {
    try {
      if (firebaseConfigured && user) {
        await signOut(auth);
      } else {
        applyData(makeInitialData());
        setTab("Inicio");
      }
    } catch (error) {
      Alert.alert("No se pudo cerrar sesiÃ³n", "IntÃ©ntalo nuevamente.");
    }
  }

  function addSleep() {
    const hours = Number(String(sleepHours).replace(",", "."));
    if (!Number.isFinite(hours) || hours <= 0 || hours > 24) {
      Alert.alert("Dato invÃ¡lido", "Introduce un nÃºmero de horas mayor que 0 y hasta 24.");
      return;
    }
    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      hours,
      quality: sleepQuality,
      date: new Date().toLocaleDateString(),
      createdAt: new Date().toISOString(),
    };
    setSleep((current) => [entry, ...current]);
    Alert.alert("Registro guardado", "Tu descanso se aÃ±adiÃ³ al historial.");
  }

  function deleteSleep(id) {
    Alert.alert("Eliminar registro", "Â¿Quieres eliminar este registro de descanso?", [
      { text: "Cancelar", style: "cancel" },
      { text: "Eliminar", style: "destructive", onPress: () => setSleep((current) => current.filter((item) => item.id !== id)) },
    ]);
  }

  function addTask() {
    const title = taskTitle.trim();
    if (!title) {
      Alert.alert("Falta la tarea", "Escribe el nombre de la tarea que quieres aÃ±adir.");
      return;
    }
    const task = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      title,
      due: taskDate.trim(),
      done: false,
      createdAt: new Date().toISOString(),
    };
    setTasks((current) => [task, ...current]);
    setTaskTitle("");
    setTaskDate("");
  }

  function toggleTask(id) {
    setTasks((current) => current.map((task) => task.id === id ? { ...task, done: !task.done } : task));
  }

  function deleteTask(id) {
    Alert.alert("Eliminar tarea", "Â¿Quieres eliminar esta tarea?", [
      { text: "Cancelar", style: "cancel" },
      { text: "Eliminar", style: "destructive", onPress: () => setTasks((current) => current.filter((task) => task.id !== id)) },
    ]);
  }

  async function scheduleReminders() {
    const parseTime = (value) => {
      const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
      return match ? { hour: Number(match[1]), minute: Number(match[2]) } : null;
    };

    const studyTime = parseTime(reminderStudy);
    const sleepTime = parseTime(reminderSleep);
    if (!studyTime || !sleepTime) {
      Alert.alert("Hora invÃ¡lida", "Utiliza el formato HH:MM, por ejemplo 21:30.");
      return;
    }

    try {
      let permission = await Notifications.getPermissionsAsync();
      if (permission.status !== "granted") {
        permission = await Notifications.requestPermissionsAsync();
      }
      if (permission.status !== "granted") {
        Alert.alert("Permiso necesario", "Activa las notificaciones desde los ajustes del telÃ©fono.");
        return;
      }

      // Cancel only the reminders created by this app, not every notification in the device.
      const oldIdsRaw = await AsyncStorage.getItem(REMINDER_IDS_KEY);
      const oldIds = oldIdsRaw ? JSON.parse(oldIdsRaw) : [];
      await Promise.all((Array.isArray(oldIds) ? oldIds : []).map((id) =>
        Notifications.cancelScheduledNotificationAsync(id).catch(() => null)
      ));

      const studyId = await Notifications.scheduleNotificationAsync({
        content: {
          title: "Tu pausa de estudio ðŸ“š",
          body: "Revisa tus prioridades y organiza un bloque de estudio con descansos.",
          data: { app: "sleep-study-ai", reminder: "study" },
        },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, ...studyTime },
      });

      const sleepId = await Notifications.scheduleNotificationAsync({
        content: {
          title: "Prepara tu descanso ðŸŒ™",
          body: "Baja el ritmo, reduce las pantallas y comienza tu rutina para dormir.",
          data: { app: "sleep-study-ai", reminder: "sleep" },
        },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, ...sleepTime },
      });

      await AsyncStorage.setItem(REMINDER_IDS_KEY, JSON.stringify([studyId, sleepId]));
      Alert.alert("Recordatorios activados", `Estudio: ${reminderStudy}. Descanso: ${reminderSleep}.`);
    } catch (error) {
      console.error("Error programando notificaciones:", error);
      Alert.alert("No se pudieron activar", "Comprueba los permisos de notificaciones e intÃ©ntalo nuevamente.");
    }
  }

  async function askAssistant() {
    const question = message.trim();
    if (!question || aiBusy) return;

    const userMessage = { role: "user", text: question };
    const nextChat = [...chat, userMessage].slice(-MAX_CHAT_MESSAGES);
    setChat(nextChat);
    setMessage("");
    setAiBusy(true);

    if (aiEndpoint.trim()) {
      try {
        const response = await fetch(aiEndpoint.trim(), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: question,
            context: {
              sleepAverage: avgSleep,
              pendingTasks: pending,
              mood,
              stress,
            },
          }),
        });

        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const result = await response.json();
        const reply = typeof result.reply === "string" && result.reply.trim()
          ? result.reply.trim()
          : "No recibÃ­ una respuesta vÃ¡lida del asistente.";
        setChat((current) => [...current, { role: "assistant", text: reply }].slice(-MAX_CHAT_MESSAGES));
      } catch (error) {
        console.warn("Error conectando con el backend de IA:", error);
        setChat((current) => [...current, {
          role: "assistant",
          text: "No pude conectar con el asistente de IA. Comprueba tu conexiÃ³n o intÃ©ntalo mÃ¡s tarde.",
        }].slice(-MAX_CHAT_MESSAGES));
      } finally {
        setAiBusy(false);
      }
      return;
    }

    const lower = question.toLocaleLowerCase();
    let answer = "Convierte tu objetivo en una acciÃ³n pequeÃ±a y concreta. Prioriza una tarea, utiliza bloques de estudio con pausas y mantÃ©n horarios regulares de descanso. Registra cÃ³mo te sientes para observar tus hÃ¡bitos.";
    if (/dormir|sueÃ±o|insomnio|descans/.test(lower)) {
      answer = "Para favorecer el sueÃ±o: mantÃ©n horarios regulares, limita la cafeÃ­na desde la tarde, reduce la luz y las pantallas antes de acostarte y crea una rutina relajante. Si las dificultades persisten o afectan tu vida diaria, consulta con un profesional de salud.";
    } else if (/examen|estudi|memor|aprend/.test(lower)) {
      answer = "Prueba el recuerdo activo: estudia una secciÃ³n, cierra tus apuntes y explica lo que recuerdas. Comprueba los errores y repasa en intervalos espaciados. Alterna bloques de concentraciÃ³n con pausas y evita sacrificar horas de sueÃ±o.";
    } else if (/estrÃ©s|estres|ansiedad|agot|cansad/.test(lower)) {
      answer = "Haz una pausa breve y respira lentamente. Anota tus pendientes, elige uno prioritario y divÃ­delo en una tarea de 10 minutos. Si el malestar es intenso o persistente, busca apoyo profesional o de bienestar universitario.";
    }
    setChat((current) => [...current, {
      role: "assistant",
      text: `${answer} (Respuesta demostrativa: conecta un servicio de IA para habilitar respuestas generativas.)`,
    }].slice(-MAX_CHAT_MESSAGES));
    setAiBusy(false);
  }

  if (!authReady || loadingData || !hydrated) {
    return (
      <SafeAreaView style={s.safe}>
        <ActivityIndicator size="large" color={C.blue} />
        <Text style={s.loading}>Preparando SLEEP & STUDY AI...</Text>
      </SafeAreaView>
    );
  }

  if (firebaseConfigured && !user) {
    return (
      <AuthScreen
        authMode={authMode}
        setAuthMode={setAuthMode}
        email={email}
        setEmail={setEmail}
        password={password}
        setPassword={setPassword}
        authName={authName}
        setAuthName={setAuthName}
        busy={busy}
        handleAuth={handleAuth}
      />
    );
  }

  const screens = {
    Inicio: (
      <HomeScreen
        profile={profile}
        avgSleep={avgSleep}
        pending={pending}
        mood={mood}
        setMood={setMood}
        stress={stress}
        setStress={setStress}
        goToSettings={() => setTab("Ajustes")}
      />
    ),
    SueÃ±o: (
      <SleepScreen
        sleep={sleep}
        sleepHours={sleepHours}
        setSleepHours={setSleepHours}
        sleepQuality={sleepQuality}
        setSleepQuality={setSleepQuality}
        addSleep={addSleep}
        deleteSleep={deleteSleep}
      />
    ),
    Estudio: (
      <StudyScreen
        tasks={tasks}
        taskTitle={taskTitle}
        setTaskTitle={setTaskTitle}
        taskDate={taskDate}
        setTaskDate={setTaskDate}
        addTask={addTask}
        toggleTask={toggleTask}
        deleteTask={deleteTask}
      />
    ),
    Asistente: (
      <AssistantScreen
        chat={chat}
        message={message}
        setMessage={setMessage}
        askAssistant={askAssistant}
        aiBusy={aiBusy}
        aiEndpoint={aiEndpoint}
      />
    ),
    Perfil: (
      <ProfileScreen
        profile={profile}
        setProfile={setProfile}
        user={user}
        logout={logout}
        cloudEnabled={firebaseConfigured}
      />
    ),
    Ajustes: (
      <SettingsScreen
        reminderStudy={reminderStudy}
        setReminderStudy={setReminderStudy}
        reminderSleep={reminderSleep}
        setReminderSleep={setReminderSleep}
        scheduleReminders={scheduleReminders}
        aiEndpoint={aiEndpoint}
      />
    ),
  };

  return (
    <SafeAreaView style={s.safe}>
      <Header />
      {screens[tab] || screens.Inicio}
      <View style={s.nav}>
        {[
          ["Inicio", "âŒ‚"],
          ["SueÃ±o", "â˜¾"],
          ["Estudio", "â–¤"],
          ["Asistente", "âœ§"],
          ["Perfil", "â—‹"],
          ["Ajustes", "âš™"],
        ].map(([name, icon]) => (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ selected: tab === name }}
            key={name}
            onPress={() => setTab(name)}
            style={s.navItem}
          >
            <Text style={{ fontSize: 17 }}>{icon}</Text>
            <Text style={[s.navText, tab === name && s.navActive]}>{name}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg, paddingTop: Platform.OS === "android" ? 8 : 0 },
  header: { backgroundColor: C.navy, paddingHorizontal: 19, paddingVertical: 15, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  brand: { color: "white", fontSize: 18, fontWeight: "800", letterSpacing: 0.8 },
  tagline: { color: "#D9E1FF", fontSize: 10, marginTop: 4 },
  logo: { width: 38, height: 38, borderRadius: 13, backgroundColor: C.blue, alignItems: "center", justifyContent: "center" },
  content: { padding: 17, paddingBottom: 28 },
  greeting: { fontSize: 25, fontWeight: "800", color: C.ink, marginTop: 5 },
  pageTitle: { fontSize: 23, fontWeight: "800", color: C.ink, marginBottom: 5 },
  sub: { fontSize: 13, lineHeight: 19, color: C.muted, marginBottom: 15 },
  metrics: { flexDirection: "row", gap: 10 },
  card: { backgroundColor: "white", borderRadius: 16, padding: 14, marginBottom: 11, borderWidth: 1, borderColor: "#EAECF3" },
  metricIcon: { fontSize: 22 },
  metricValue: { fontSize: 24, fontWeight: "800", color: C.navy, marginTop: 4 },
  metricLabel: { fontSize: 10, color: C.muted, marginTop: 3 },
  cardTitle: { fontSize: 15, fontWeight: "700", color: C.ink, marginBottom: 8 },
  body: { fontSize: 13, lineHeight: 20, color: C.ink },
  label: { fontSize: 12, fontWeight: "600", color: C.muted, marginBottom: 6, marginTop: 3 },
  input: { borderWidth: 1, borderColor: "#E0E4EF", borderRadius: 11, paddingHorizontal: 12, paddingVertical: 10, color: C.ink, backgroundColor: "#FBFCFF", fontSize: 14, marginBottom: 4 },
  button: { backgroundColor: C.blue, paddingVertical: 13, paddingHorizontal: 14, borderRadius: 12, alignItems: "center", marginTop: 7, marginBottom: 4 },
  buttonSecondary: { backgroundColor: C.lavender, borderWidth: 1, borderColor: "#DCE2FF" },
  buttonText: { color: "white", fontWeight: "700", fontSize: 13 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginBottom: 10 },
  chip: { borderWidth: 1, borderColor: "#DDE2F0", borderRadius: 20, paddingVertical: 7, paddingHorizontal: 11, backgroundColor: "#FAFBFF" },
  chipSelected: { backgroundColor: C.lavender, borderColor: C.blue },
  chipText: { fontSize: 11, color: C.muted },
  chipTextSelected: { color: C.blue, fontWeight: "700" },
  sectionTitle: { fontSize: 17, fontWeight: "800", color: C.ink, marginVertical: 10 },
  note: { fontSize: 10.5, lineHeight: 16, color: C.muted, marginVertical: 7 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  pill: { backgroundColor: C.lavender, color: C.blue, borderRadius: 20, overflow: "hidden", paddingVertical: 5, paddingHorizontal: 10, fontWeight: "700" },
  muted: { fontSize: 10, color: C.muted, marginTop: 3 },
  done: { textDecorationLine: "line-through", color: C.muted },
  bubble: { maxWidth: "88%", borderRadius: 15, padding: 12, marginBottom: 9 },
  aiBubble: { backgroundColor: "white", alignSelf: "flex-start", borderWidth: 1, borderColor: "#EAECF3" },
  userBubble: { backgroundColor: C.lavender, alignSelf: "flex-end" },
  composer: { flexDirection: "row", alignItems: "center", gap: 7 },
  send: { backgroundColor: C.blue, borderRadius: 11, paddingHorizontal: 14, paddingVertical: 13 },
  nav: { flexDirection: "row", backgroundColor: "white", borderTopWidth: 1, borderTopColor: "#E8EAF1", paddingVertical: 8, paddingBottom: 9, justifyContent: "space-around" },
  navItem: { alignItems: "center", minWidth: 45, gap: 2 },
  navText: { fontSize: 9, color: C.muted },
  navActive: { color: C.blue, fontWeight: "800" },
  authWrap: { flex: 1, justifyContent: "center", padding: 20 },
  authBrand: { fontSize: 25, fontWeight: "900", color: C.navy, textAlign: "center", letterSpacing: 1 },
  authSubtitle: { fontSize: 13, color: C.muted, textAlign: "center", marginTop: 6, marginBottom: 24 },
  loading: { textAlign: "center", marginTop: 15, color: C.muted },
  deleteAction: { paddingHorizontal: 8, paddingVertical: 6 },
  deleteText: { color: C.red, fontSize: 11, fontWeight: "700" },
});