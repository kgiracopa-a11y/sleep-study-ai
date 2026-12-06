import React, { useEffect, useMemo, useState } from "react";
import {
  SafeAreaView, View, Text, TextInput, TouchableOpacity, ScrollView,
  StyleSheet, Alert, Platform, ActivityIndicator
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { initializeApp, getApps } from "firebase/app";
import {
  getAuth, onAuthStateChanged, createUserWithEmailAndPassword,
  signInWithEmailAndPassword, signOut, updateProfile
} from "firebase/auth";
import {
  getFirestore, doc, getDoc, setDoc, serverTimestamp
} from "firebase/firestore";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true, shouldPlaySound: false, shouldSetBadge: false,
  }),
});

const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY || "REEMPLAZAR_API_KEY",
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN || "REEMPLAZAR.firebaseapp.com",
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || "REEMPLAZAR_PROJECT_ID",
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET || "REEMPLAZAR.appspot.com",
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "REEMPLAZAR",
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID || "REEMPLAZAR_APP_ID",
};
const firebaseConfigured = !firebaseConfig.apiKey.startsWith("REEMPLAZAR") &&
  !firebaseConfig.projectId.startsWith("REEMPLAZAR");
let auth = null, db = null;
if (firebaseConfigured) {
  const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);
}
const LOCAL_KEY = "sleep-study-ai-v2";
const C = { navy:"#172554", blue:"#5276D8", lavender:"#EEF0FF", bg:"#F6F7FB", ink:"#20263A", muted:"#697386", white:"#FFFFFF", green:"#25845A", red:"#B54747" };

function Card({children, style}) { return <View style={[s.card, style]}>{children}</View>; }
function Button({title,onPress,secondary=false,disabled=false}) {
  return <TouchableOpacity disabled={disabled} onPress={onPress} style={[s.button,secondary&&s.buttonSecondary,disabled&&{opacity:.5}]}>
    <Text style={[s.buttonText,secondary&&{color:C.navy}]}>{title}</Text>
  </TouchableOpacity>;
}
function Input({label,value,onChangeText,placeholder,secureTextEntry=false,keyboardType="default",autoCapitalize="sentences"}) {
  return <View style={{marginBottom:12}}>
    {!!label && <Text style={s.label}>{label}</Text>}
    <TextInput style={s.input} value={value} onChangeText={onChangeText} placeholder={placeholder}
      secureTextEntry={secureTextEntry} keyboardType={keyboardType} autoCapitalize={autoCapitalize}
      autoCorrect={false}/>
  </View>;
}
function ChipGroup({items,value,onChange}) {
  return <View style={s.chips}>{items.map(x=><TouchableOpacity key={x} onPress={()=>onChange(x)} style={[s.chip,value===x&&s.chipSelected]}>
    <Text style={[s.chipText,value===x&&s.chipTextSelected]}>{x}</Text>
  </TouchableOpacity>)}</View>;
}

export default function App() {
  const [user,setUser] = useState(null);
  const [authReady,setAuthReady] = useState(!firebaseConfigured);
  const [authMode,setAuthMode] = useState("login");
  const [email,setEmail] = useState("");
  const [password,setPassword] = useState("");
  const [authName,setAuthName] = useState("");
  const [busy,setBusy] = useState(false);
  const [tab,setTab] = useState("Inicio");
  const [profile,setProfile] = useState({name:"",university:"",career:"",semester:""});
  const [sleep,setSleep] = useState([]);
  const [tasks,setTasks] = useState([]);
  const [mood,setMood] = useState("Bien");
  const [stress,setStress] = useState("Moderado");
  const [sleepHours,setSleepHours] = useState("7.5");
  const [sleepQuality,setSleepQuality] = useState("Buena");
  const [taskTitle,setTaskTitle] = useState("");
  const [taskDate,setTaskDate] = useState("");
  const [message,setMessage] = useState("");
  const [chat,setChat] = useState([{role:"assistant",text:"¡Hola! Soy tu asistente integral. Puedo ayudarte a organizar tus estudios y desarrollar hábitos saludables de descanso. ¿Qué te gustaría trabajar hoy?"}]);
  const [reminderStudy,setReminderStudy] = useState("16:00");
  const [reminderSleep,setReminderSleep] = useState("22:00");
  const [aiEndpoint,setAiEndpoint] = useState(process.env.EXPO_PUBLIC_AI_ENDPOINT || "");
  const [loadingData,setLoadingData] = useState(false);

  useEffect(()=>{
    if (!firebaseConfigured) { loadLocal(); return; }
    const unsub=onAuthStateChanged(auth, async u=>{
      setUser(u); setAuthReady(true);
      if (u) await loadCloud(u);
    });
    return unsub;
  },[]);

  async function loadLocal() {
    try {
      const raw=await AsyncStorage.getItem(LOCAL_KEY);
      if(raw) {
        const d=JSON.parse(raw);
        setProfile(d.profile||profile); setSleep(d.sleep||[]); setTasks(d.tasks||[]);
        setMood(d.mood||"Bien"); setStress(d.stress||"Moderado");
        setChat(d.chat||chat); setReminderStudy(d.reminderStudy||"16:00"); setReminderSleep(d.reminderSleep||"22:00");
      }
    } catch(e) { console.warn(e); }
  }
  async function loadCloud(u) {
    setLoadingData(true);
    try {
      const snap=await getDoc(doc(db,"users",u.uid));
      if(snap.exists()) {
        const d=snap.data();
        setProfile(d.profile||{name:u.displayName||"",university:"",career:"",semester:""});
        setSleep(d.sleep||[]); setTasks(d.tasks||[]); setMood(d.mood||"Bien");
        setStress(d.stress||"Moderado"); setChat(d.chat||chat);
        setReminderStudy(d.reminderStudy||"16:00"); setReminderSleep(d.reminderSleep||"22:00");
      } else {
        setProfile(p=>({...p,name:u.displayName||""}));
        await persistCloud(u.uid,{profile:{...profile,name:u.displayName||""},sleep:[],tasks:[],mood,stress,chat,reminderStudy,reminderSleep});
      }
    } catch(e) { Alert.alert("No se pudo cargar",e.message); }
    setLoadingData(false);
  }
  async function persistCloud(uid, data) {
    await setDoc(doc(db,"users",uid),{...data,updatedAt:serverTimestamp()},{merge:true});
  }
  useEffect(()=>{
    const data={profile,sleep,tasks,mood,stress,chat,reminderStudy,reminderSleep};
    if(firebaseConfigured && user) persistCloud(user.uid,data).catch(e=>console.warn("Cloud sync:",e));
    else AsyncStorage.setItem(LOCAL_KEY,JSON.stringify(data)).catch(console.warn);
  },[profile,sleep,tasks,mood,stress,chat,reminderStudy,reminderSleep,user]);

  async function handleAuth() {
    if(!email.trim() || password.length<6) return Alert.alert("Revisa tus datos","Introduce un correo válido y una contraseña de al menos 6 caracteres.");
    if(!firebaseConfigured) return Alert.alert("Falta configurar Firebase","Para activar cuentas reales, configura las variables EXPO_PUBLIC_FIREBASE_* siguiendo el archivo CONFIGURACION.md. El modo local está disponible sin cuenta.");
    setBusy(true);
    try {
      if(authMode==="register") {
        const cred=await createUserWithEmailAndPassword(auth,email.trim(),password);
        if(authName.trim()) await updateProfile(cred.user,{displayName:authName.trim()});
      } else await signInWithEmailAndPassword(auth,email.trim(),password);
    } catch(e) { Alert.alert("No se pudo acceder",friendlyAuthError(e.code)); }
    setBusy(false);
  }
  function friendlyAuthError(code) {
    const map={"auth/email-already-in-use":"Ese correo ya está registrado.","auth/invalid-email":"El correo no es válido.","auth/weak-password":"La contraseña es demasiado débil.","auth/invalid-credential":"Correo o contraseña incorrectos.","auth/user-not-found":"No existe una cuenta con ese correo.","auth/wrong-password":"Contraseña incorrecta."};
    return map[code]||"Ocurrió un error. Comprueba tu conexión y los datos.";
  }
  async function logout() {
    if(firebaseConfigured && user) await signOut(auth);
    else { setUser(null); setAuthMode("login"); }
  }
  const avgSleep=useMemo(()=>sleep.length?(sleep.reduce((a,x)=>a+Number(x.hours),0)/sleep.length).toFixed(1):"—",[sleep]);
  const pending=tasks.filter(t=>!t.done).length;

  function addSleep() {
    const h=Number(sleepHours.replace(",",".")); 
    if(!Number.isFinite(h)||h<=0||h>24) return Alert.alert("Dato inválido","Introduce un número de horas entre 0 y 24.");
    setSleep([{id:String(Date.now()),hours:h,quality:sleepQuality,date:new Date().toLocaleDateString()} ,...sleep]);
    Alert.alert("Registro guardado","Tu descanso se añadió al historial.");
  }
  function addTask() {
    if(!taskTitle.trim()) return;
    setTasks([{id:String(Date.now()),title:taskTitle.trim(),due:taskDate.trim(),done:false,createdAt:new Date().toISOString()},...tasks]);
    setTaskTitle(""); setTaskDate("");
  }
  function toggleTask(id) { setTasks(tasks.map(t=>t.id===id?{...t,done:!t.done}:t)); }

  async function scheduleReminders() {
    const {status}=await Notifications.requestPermissionsAsync();
    if(status!=="granted") return Alert.alert("Permiso necesario","Activa las notificaciones desde los ajustes del teléfono.");
    const parse=(v)=>{const m=/^([01]?\d|2[0-3]):([0-5]\d)$/.exec(v);return m?{hour:Number(m[1]),minute:Number(m[2])}:null;};
    const st=parse(reminderStudy), sl=parse(reminderSleep);
    if(!st||!sl) return Alert.alert("Hora inválida","Utiliza el formato HH:MM, por ejemplo 21:30.");
    await Notifications.cancelAllScheduledNotificationsAsync();
    await Notifications.scheduleNotificationAsync({content:{title:"Tu pausa de estudio 📚",body:"Revisa tus prioridades y organiza un bloque de estudio con descansos."},trigger:{type:Notifications.SchedulableTriggerInputTypes.DAILY,...st}});
    await Notifications.scheduleNotificationAsync({content:{title:"Prepara tu descanso 🌙",body:"Baja el ritmo, reduce las pantallas y comienza tu rutina para dormir."},trigger:{type:Notifications.SchedulableTriggerInputTypes.DAILY,...sl}});
    Alert.alert("Recordatorios activados",`Estudio: ${reminderStudy}. Descanso: ${reminderSleep}.`);
  }

  async function askAssistant() {
    const q=message.trim(); if(!q) return;
    const next=[...chat,{role:"user",text:q}]; setChat(next); setMessage("");
    if(aiEndpoint.trim()) {
      try {
        const response=await fetch(aiEndpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({message:q,context:{profile,sleepAverage:avgSleep,pendingTasks:pending,mood,stress}})});
        if(!response.ok) throw new Error("El servicio de IA respondió con un error.");
        const data=await response.json();
        setChat([...next,{role:"assistant",text:data.reply||"No recibí una respuesta válida del asistente."}]);
        return;
      } catch(e) {
        setChat([...next,{role:"assistant",text:"No pude conectar con el asistente de IA. Comprueba la conexión o inténtalo más tarde."}]);
        return;
      }
    }
    const l=q.toLowerCase();
    let a="Convierte tu objetivo en una acción pequeña y concreta. Prioriza una tarea, utiliza bloques de estudio con pausas y mantén horarios regulares de descanso. Registra cómo te sientes para observar tus hábitos.";
    if(/dormir|sueño|insomnio|descans/.test(l)) a="Para favorecer el sueño: mantén horarios regulares, limita la cafeína desde la tarde, reduce la luz y las pantallas antes de acostarte y crea una rutina relajante. Si las dificultades persisten o afectan tu vida diaria, consulta con un profesional de salud.";
    else if(/examen|estudi|memor|aprend/.test(l)) a="Prueba el recuerdo activo: estudia una sección, cierra tus apuntes y explica lo que recuerdas. Comprueba los errores y repasa en intervalos espaciados. Alterna bloques de concentración con pausas y evita sacrificar horas de sueño.";
    else if(/estrés|ansiedad|agot|cansad/.test(l)) a="Haz una pausa breve y respira lentamente. Anota tus pendientes, elige uno prioritario y divídelo en una tarea de 10 minutos. Si el malestar es intenso o persistente, busca apoyo profesional o de bienestar universitario.";
    setChat([...next,{role:"assistant",text:a+" (Respuesta demostrativa: conecta un servicio de IA para habilitar respuestas generativas.)"}]);
  }

  function Header() { return <View style={s.header}><View><Text style={s.brand}>SLEEP & STUDY AI</Text><Text style={s.tagline}>Duerme mejor. Estudia mejor. Vive mejor.</Text></View><View style={s.logo}><Text style={{color:"white",fontSize:19}}>✦</Text></View></View>; }
  function Home() { return <ScrollView contentContainerStyle={s.content}>
    <Text style={s.greeting}>Hola{profile.name?`, ${profile.name}`:""} 👋</Text><Text style={s.sub}>Un espacio para cuidar tu descanso y avanzar en tus estudios.</Text>
    <View style={s.metrics}><Card style={{flex:1}}><Text style={s.metricIcon}>🌙</Text><Text style={s.metricValue}>{avgSleep}{avgSleep!=="—"?" h":""}</Text><Text style={s.metricLabel}>Promedio de sueño registrado</Text></Card><Card style={{flex:1}}><Text style={s.metricIcon}>📚</Text><Text style={s.metricValue}>{pending}</Text><Text style={s.metricLabel}>Tareas pendientes</Text></Card></View>
    <Card><Text style={s.cardTitle}>¿Cómo te sientes hoy?</Text><Text style={s.label}>Estado de ánimo</Text><ChipGroup items={["Muy bien","Bien","Regular","Mal"]} value={mood} onChange={setMood}/><Text style={s.label}>Nivel de estrés percibido</Text><ChipGroup items={["Bajo","Moderado","Alto"]} value={stress} onChange={setStress}/></Card>
    <Card><Text style={s.cardTitle}>Consejo para hoy ✨</Text><Text style={s.body}>Elige una prioridad académica, estudia con pausas y procura mantener un horario regular de descanso.</Text></Card>
    <Button title="Configurar notificaciones" onPress={()=>setTab("Ajustes")}/>
  </ScrollView>; }
  function Sleep() { return <ScrollView contentContainerStyle={s.content}><Text style={s.pageTitle}>Mi sueño 🌙</Text><Text style={s.sub}>Registra tus horas y la calidad percibida del descanso.</Text>
    <Card><Input label="Horas dormidas" value={sleepHours} onChangeText={setSleepHours} placeholder="Ej. 7.5" keyboardType="decimal-pad"/><Text style={s.label}>Calidad percibida</Text><ChipGroup items={["Buena","Regular","Mala"]} value={sleepQuality} onChange={setSleepQuality}/><Button title="Guardar registro" onPress={addSleep}/></Card>
    <Text style={s.sectionTitle}>Historial de descanso</Text>{sleep.length===0?<Card><Text style={s.body}>Todavía no tienes registros.</Text></Card>:sleep.map(x=><Card key={x.id}><View style={s.rowBetween}><Text style={s.cardTitle}>{x.date}</Text><Text style={s.pill}>{x.hours} h</Text></View><Text style={s.body}>Calidad: {x.quality}</Text></Card>)}
    <Text style={s.note}>Como orientación general, la mayoría de los adultos necesita al menos 7 horas de sueño por noche. Esta aplicación no mide fases del sueño ni diagnostica trastornos.</Text>
  </ScrollView>; }
  function Study() { return <ScrollView contentContainerStyle={s.content}><Text style={s.pageTitle}>Mi estudio 📚</Text><Text style={s.sub}>Organiza tus tareas y visualiza tu avance.</Text>
    <Card><Input label="Tarea o tema" value={taskTitle} onChangeText={setTaskTitle} placeholder="Ej. Repasar anatomía"/><Input label="Fecha límite (opcional)" value={taskDate} onChangeText={setTaskDate} placeholder="Ej. 15/12/2026"/><Button title="Añadir tarea" onPress={addTask}/></Card>
    <Text style={s.sectionTitle}>Mis tareas</Text>{tasks.length===0?<Card><Text style={s.body}>Aún no has añadido tareas.</Text></Card>:tasks.map(t=><TouchableOpacity key={t.id} onPress={()=>toggleTask(t.id)}><Card><View style={s.rowBetween}><View style={{flex:1}}><Text style={[s.body,t.done&&s.done]}>{t.done?"✓  ":"○  "}{t.title}</Text>{!!t.due&&<Text style={s.muted}>Fecha límite: {t.due}</Text>}</View><Text style={s.muted}>{t.done?"Hecha":"Pendiente"}</Text></View></Card></TouchableOpacity>)}
    <Text style={s.note}>Técnicas útiles: recuerdo activo, repetición espaciada y pausas regulares.</Text>
  </ScrollView>; }
  function Assistant() { return <View style={[s.content,{flex:1}]}><Text style={s.pageTitle}>Asistente integral ✨</Text><Text style={s.sub}>Apoyo para estudio, descanso y bienestar.</Text>
    <ScrollView style={{flex:1}}>{chat.map((m,i)=><View key={i} style={[s.bubble,m.role==="user"?s.userBubble:s.aiBubble]}><Text style={s.body}>{m.text}</Text></View>)}</ScrollView>
    <View style={s.composer}><TextInput style={[s.input,{flex:1,marginBottom:0}]} value={message} onChangeText={setMessage} placeholder="Escribe tu consulta..." multiline/><TouchableOpacity style={s.send} onPress={askAssistant}><Text style={{color:"white",fontWeight:"700"}}>Enviar</Text></TouchableOpacity></View>
    {!aiEndpoint&&<Text style={s.note}>Modo demostración. Para respuestas generativas configura un backend seguro de IA (ver CONFIGURACION.md).</Text>}
  </View>; }
  function Profile() { return <ScrollView contentContainerStyle={s.content}><Text style={s.pageTitle}>Mi perfil 👤</Text><Card>
    <Input label="Nombre" value={profile.name} onChangeText={v=>setProfile({...profile,name:v})} placeholder="Tu nombre"/>
    <Input label="Universidad" value={profile.university} onChangeText={v=>setProfile({...profile,university:v})} placeholder="Tu universidad"/>
    <Input label="Carrera" value={profile.career} onChangeText={v=>setProfile({...profile,career:v})} placeholder="Tu carrera"/>
    <Input label="Semestre o año (opcional)" value={profile.semester} onChangeText={v=>setProfile({...profile,semester:v})} placeholder="Ej. 3er semestre"/>
    <Text style={s.note}>{firebaseConfigured?"Tu perfil y registros se sincronizan con tu cuenta.":"Modo local: la información se guarda en este dispositivo. Configura Firebase para cuentas y sincronización en la nube."}</Text>
    {!!user&&<Text style={s.note}>Cuenta: {user.email}</Text>}
    <Button title="Cerrar sesión" secondary onPress={logout}/>
  </Card><Card><Text style={s.cardTitle}>Privacidad</Text><Text style={s.body}>Registra solo información necesaria. No incluyas datos médicos sensibles. Consulta CONFIGURACION.md para reglas de acceso y protección de datos.</Text></Card></ScrollView>; }
  function Settings() { return <ScrollView contentContainerStyle={s.content}><Text style={s.pageTitle}>Notificaciones ⚙️</Text><Text style={s.sub}>Configura recordatorios diarios en tu teléfono.</Text><Card>
    <Input label="Recordatorio de estudio (HH:MM)" value={reminderStudy} onChangeText={setReminderStudy} placeholder="16:00"/>
    <Input label="Recordatorio para descansar (HH:MM)" value={reminderSleep} onChangeText={setReminderSleep} placeholder="22:00"/>
    <Button title="Guardar y activar recordatorios" onPress={scheduleReminders}/>
    <Text style={s.note}>Los avisos son recordatorios generales y puedes desactivarlos desde los ajustes del teléfono.</Text>
  </Card><Card><Text style={s.cardTitle}>Servicio de IA</Text><Text style={s.body}>El asistente está en modo demostración hasta que se configure un endpoint backend seguro.</Text></Card></ScrollView>; }

  if(!authReady || loadingData) return <SafeAreaView style={s.safe}><ActivityIndicator size="large" color={C.blue}/><Text style={s.loading}>Preparando SLEEP & STUDY AI...</Text></SafeAreaView>;
  if(firebaseConfigured && !user) return <SafeAreaView style={s.safe}><View style={s.authWrap}><Text style={s.authBrand}>SLEEP & STUDY AI</Text><Text style={s.authSubtitle}>Tu bienestar, tu aprendizaje</Text><Card>
    <Text style={s.pageTitle}>{authMode==="login"?"Bienvenido":"Crear cuenta"}</Text>
    {authMode==="register"&&<Input label="Nombre" value={authName} onChangeText={setAuthName} placeholder="Tu nombre"/>}
    <Input label="Correo electrónico" value={email} onChangeText={setEmail} placeholder="correo@ejemplo.com" keyboardType="email-address" autoCapitalize="none"/>
    <Input label="Contraseña (mínimo 6 caracteres)" value={password} onChangeText={setPassword} placeholder="Contraseña" secureTextEntry/>
    <Button title={busy?"Procesando...":authMode==="login"?"Iniciar sesión":"Crear cuenta"} onPress={handleAuth} disabled={busy}/>
    <Button title={authMode==="login"?"No tengo cuenta · Registrarme":"Ya tengo cuenta · Iniciar sesión"} secondary onPress={()=>setAuthMode(authMode==="login"?"register":"login")}/>
  </Card><Text style={s.note}>Al continuar, aceptas utilizar la aplicación como herramienta educativa de bienestar. No sustituye atención médica ni psicológica.</Text></View></SafeAreaView>;

  const screens={"Inicio":Home,"Sueño":Sleep,"Estudio":Study,"Asistente":Assistant,"Perfil":Profile,"Ajustes":Settings};
  const Screen=screens[tab];
  return <SafeAreaView style={s.safe}><Header/><Screen/>
    <View style={s.nav}>{[["Inicio","⌂"],["Sueño","☾"],["Estudio","▤"],["Asistente","✧"],["Perfil","○"],["Ajustes","⚙"]].map(([x,ico])=><TouchableOpacity key={x} onPress={()=>setTab(x)} style={s.navItem}><Text style={{fontSize:17}}>{ico}</Text><Text style={[s.navText,tab===x&&s.navActive]}>{x}</Text></TouchableOpacity>)}</View>
  </SafeAreaView>;
}

const s=StyleSheet.create({
 safe:{flex:1,backgroundColor:C.bg,paddingTop:Platform.OS==="android"?8:0},
 header:{backgroundColor:C.navy,paddingHorizontal:19,paddingVertical:15,flexDirection:"row",alignItems:"center",justifyContent:"space-between"},
 brand:{color:"white",fontSize:18,fontWeight:"800",letterSpacing:.8},tagline:{color:"#D9E1FF",fontSize:10,marginTop:4},
 logo:{width:38,height:38,borderRadius:13,backgroundColor:C.blue,alignItems:"center",justifyContent:"center"},
 content:{padding:17,paddingBottom:28},greeting:{fontSize:25,fontWeight:"800",color:C.ink,marginTop:5},
 pageTitle:{fontSize:23,fontWeight:"800",color:C.ink,marginBottom:5},sub:{fontSize:13,lineHeight:19,color:C.muted,marginBottom:15},
 metrics:{flexDirection:"row",gap:10},card:{backgroundColor:"white",borderRadius:16,padding:14,marginBottom:11,borderWidth:1,borderColor:"#EAECF3"},
 metricIcon:{fontSize:22},metricValue:{fontSize:24,fontWeight:"800",color:C.navy,marginTop:4},metricLabel:{fontSize:10,color:C.muted,marginTop:3},
 cardTitle:{fontSize:15,fontWeight:"700",color:C.ink,marginBottom:8},body:{fontSize:13,lineHeight:20,color:C.ink},
 label:{fontSize:12,fontWeight:"600",color:C.muted,marginBottom:6,marginTop:3},
 input:{borderWidth:1,borderColor:"#E0E4EF",borderRadius:11,paddingHorizontal:12,paddingVertical:10,color:C.ink,backgroundColor:"#FBFCFF",fontSize:14,marginBottom:4},
 button:{backgroundColor:C.blue,paddingVertical:13,paddingHorizontal:14,borderRadius:12,alignItems:"center",marginTop:7,marginBottom:4},
 buttonSecondary:{backgroundColor:C.lavender,borderWidth:1,borderColor:"#DCE2FF"},
 buttonText:{color:"white",fontWeight:"700",fontSize:13},
 chips:{flexDirection:"row",flexWrap:"wrap",gap:7,marginBottom:10},chip:{borderWidth:1,borderColor:"#DDE2F0",borderRadius:20,paddingVertical:7,paddingHorizontal:11,backgroundColor:"#FAFBFF"},
 chipSelected:{backgroundColor:C.lavender,borderColor:C.blue},chipText:{fontSize:11,color:C.muted},chipTextSelected:{color:C.blue,fontWeight:"700"},
 sectionTitle:{fontSize:17,fontWeight:"800",color:C.ink,marginVertical:10},note:{fontSize:10.5,lineHeight:16,color:C.muted,marginVertical:7},
 rowBetween:{flexDirection:"row",justifyContent:"space-between",alignItems:"center"},pill:{backgroundColor:C.lavender,color:C.blue,borderRadius:20,overflow:"hidden",paddingVertical:5,paddingHorizontal:10,fontWeight:"700"},
 muted:{fontSize:10,color:C.muted},done:{textDecorationLine:"line-through",color:C.muted},
 bubble:{maxWidth:"88%",borderRadius:15,padding:12,marginBottom:9},aiBubble:{backgroundColor:"white",alignSelf:"flex-start",borderWidth:1,borderColor:"#EAECF3"},
 userBubble:{backgroundColor:C.lavender,alignSelf:"flex-end"},composer:{flexDirection:"row",alignItems:"center",gap:7},send:{backgroundColor:C.blue,borderRadius:11,paddingHorizontal:14,paddingVertical:13},
 nav:{flexDirection:"row",backgroundColor:"white",borderTopWidth:1,borderTopColor:"#E8EAF1",paddingVertical:8,paddingBottom:9,justifyContent:"space-around"},
 navItem:{alignItems:"center",minWidth:45,gap:2},navText:{fontSize:9,color:C.muted},navActive:{color:C.blue,fontWeight:"800"},
 authWrap:{flex:1,justifyContent:"center",padding:20},authBrand:{fontSize:25,fontWeight:"900",color:C.navy,textAlign:"center",letterSpacing:1},authSubtitle:{fontSize:13,color:C.muted,textAlign:"center",marginTop:6,marginBottom:24},
 loading:{textAlign:"center",marginTop:15,color:C.muted}
});
