import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

import { Button } from "../../components/Button";
import { PressableScale } from "../../components/PressableScale";
import { PillArt } from "../../components/PillArt";
import { Notice, Screen, Surface } from "../../components/Screen";
import { TextField } from "../../components/TextField";
import { notifySuccess } from "../../feedback/haptics";
import { showToast } from "../../feedback/toastStore";
import { updateSetting, useSettings } from "../../settings/settingsStore";
import { makeStyles, useTheme } from "../../theme";
import { formatCount, formatTime, joinNames, kindOf, unitOf } from "../../utils/format";
import { useHardwareBack } from "../../utils/useHardwareBack";
import { MedicationForm } from "../medications/MedicationForm";
import { describeSchedule } from "../medications/schedule";
import { discardOrder, pickPdf, pickPhoto, readOrder, takePhoto } from "./ordersService";

const NOTHING_READ = "No encontré medicinas ahí. Toma la foto de cerca, con buena luz y con la hoja completa.";

// Lo que la API guarda de una medicina; lo demás solo sirve para revisarla.
function medicationOf({ written: _written, needs_review: _needsReview, already_saved: _alreadySaved, ...medication }) {
  return medication;
}

// "30" o "29,5"; vacío es "no sé" y queda en 0. null si no es un número.
function quantityOf(text) {
  const quantity = Number(text.trim().replace(",", "."));
  return quantity >= 0 && quantity <= 1000 && Number.isInteger(quantity * 2) ? quantity : null;
}

function Reading({ order }) {
  const theme = useTheme();
  const styles = useStyles();
  return (
    <Surface style={styles.card}>
      {order.isImage ? <Image accessibilityLabel="Foto de la orden" resizeMode="contain" source={{ uri: order.uri }} style={styles.photo} /> : null}
      <View accessibilityLiveRegion="polite" style={styles.row}>
        <ActivityIndicator color={theme.colors.brand} />
        <Text style={styles.body}>Leyendo tu orden. Tarda unos segundos.</Text>
      </View>
    </Surface>
  );
}

// Pequeña para dejar ver la medicina; al tocarla crece para leer la letra del papel.
function Paper({ uri }) {
  const theme = useTheme();
  const styles = useStyles();
  const [isLarge, setIsLarge] = useState(false);
  const label = isLarge ? "Ver la foto más pequeña" : "Ver la foto más grande";

  return (
    <Surface style={styles.paper}>
      <PressableScale accessibilityLabel={label} accessibilityRole="button" contentStyle={styles.paperContent} onPress={() => setIsLarge(!isLarge)}>
        <Image resizeMode="contain" source={{ uri }} style={[styles.photo, isLarge ? styles.photoLarge : null]} />
        <View style={styles.paperHint}>
          <Ionicons color={theme.colors.brand} name={isLarge ? "contract-outline" : "expand-outline"} size={20} />
          <Text style={styles.paperHintText}>{label}</Text>
        </View>
      </PressableScale>
    </Surface>
  );
}

/** Una medicina leída, para compararla con el papel antes de guardarla. */
function Review({ order, item, stock, onStock }) {
  const theme = useTheme();
  const styles = useStyles();
  const times = item.schedule?.times ?? [];

  return (
    <>
      {order.isImage ? <Paper uri={order.uri} /> : null}
      {item.already_saved ? <Notice tone="info">Parece que ya tienes esta medicina guardada. Si algo cambió, ábrela en Medicinas.</Notice> : null}
      {!item.already_saved && item.needs_review ? <Notice>Aquí tengo dudas. Compárala con el papel antes de guardarla.</Notice> : null}
      <Surface style={styles.card}>
        <View style={styles.row}>
          <View style={styles.pill}><PillArt size={52} unit={kindOf(item)} /></View>
          <View style={styles.flex}>
            <Text style={styles.name}>{item.name}</Text>
            <Text style={styles.detail}>{item.dose_label}</Text>
          </View>
        </View>
        <View style={styles.row}>
          <Ionicons color={theme.colors.brand} name="time-outline" size={24} />
          <View style={styles.flex}>
            <Text style={styles.body}>{item.schedule ? describeSchedule(item.schedule, unitOf(item)) : "La orden no dice a qué hora."}</Text>
            {times.length > 0 ? <Text style={styles.detail}>{`Te avisaré a las ${joinNames(times.map(formatTime))}`}</Text> : null}
            {item.schedule?.instructions ? <Text style={styles.detail}>{item.schedule.instructions}</Text> : null}
          </View>
        </View>
        {item.written ? <Text style={styles.written}>{`En la orden leí: «${item.written}»`}</Text> : null}
        {item.already_saved ? null : (
          <TextField accessibilityLabel="Cuántas tienes" helper="Si no sabes, déjalo vacío." keyboardType="decimal-pad" label="¿Cuántas tienes en casa?" onChangeText={onStock} placeholder="Ej. 30" value={stock} />
        )}
      </Surface>
    </>
  );
}

/** Orden médica en foto o PDF: se lee, y la persona revisa las medicinas de una en una antes de guardarlas. */
export function OrderScreen({ backLabel, errorMessage, isSaving, onSave, onExit }) {
  const styles = useStyles();
  const { aiEnabled } = useSettings();
  const [order, setOrder] = useState(null);
  const [items, setItems] = useState(null);
  const [index, setIndex] = useState(0);
  const [stock, setStock] = useState("");
  const [isEditing, setIsEditing] = useState(false);
  const [error, setError] = useState(null);
  const saved = useRef(0);
  const current = useRef(null);
  const isOpen = useRef(true);
  const item = items?.[index];

  const forget = () => {
    discardOrder(current.current);
    current.current = null;
  };

  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
      forget();
    };
  }, []);

  const show = (list, position) => {
    setItems(list);
    setIndex(position);
    setStock(list[position].stock_quantity ? String(list[position].stock_quantity).replace(".", ",") : "");
    setError(null);
  };

  const open = async (pick) => {
    setError(null);
    let picked = null;
    try {
      picked = await pick();
      if (!picked) {
        return;
      }
      if (!isOpen.current) {
        discardOrder(picked);
        return;
      }
      forget();
      current.current = picked;
      setOrder(picked);
      const read = await readOrder(picked);
      // La persona volvió atrás mientras se leía: la respuesta ya no es para nadie.
      if (current.current !== picked) {
        return;
      }
      if (read.length === 0) {
        throw new Error(NOTHING_READ);
      }
      show(read, 0);
    } catch (failure) {
      if (isOpen.current && current.current === picked) {
        forget();
        setOrder(null);
        setError(failure instanceof Error ? failure.message : NOTHING_READ);
      }
    }
  };

  const goNext = (list = items) => {
    setIsEditing(false);
    if (index + 1 < list.length) {
      show(list, index + 1);
      return;
    }
    if (saved.current > 0) {
      showToast({ message: formatCount(saved.current, "medicina guardada", "medicinas guardadas"), tone: "success" });
    }
    onExit();
  };

  const save = async (medication) => {
    try {
      await onSave(medication);
      notifySuccess();
      saved.current += 1;
      // Si la persona vuelve atrás, no la guarda dos veces.
      goNext(items.map((each) => (each === item ? { ...each, already_saved: true } : each)));
    } catch {
      // El mensaje queda en pantalla con `errorMessage`.
    }
  };

  const confirm = () => {
    const quantity = quantityOf(stock);
    if (quantity === null) {
      setError("Escribe cuántas tienes, por ejemplo 30 o 29,5.");
      return;
    }
    setError(null);
    void save({ ...medicationOf(item), stock_quantity: quantity });
  };

  const goBack = () => {
    setError(null);
    if (isEditing) {
      setIsEditing(false);
    } else if (item && index > 0) {
      show(items, index - 1);
    } else if (order) {
      forget();
      setOrder(null);
      setItems(null);
    } else {
      onExit();
    }
  };
  useHardwareBack(true, goBack);

  if (item && isEditing) {
    const draft = { ...medicationOf(item), stock_quantity: quantityOf(stock) ?? item.stock_quantity };
    return <MedicationForm errorMessage={errorMessage} isSaving={isSaving} medication={draft} onBack={goBack} onSave={(values) => save({ ...draft, ...values })} />;
  }

  if (item) {
    const isLast = index + 1 === items.length;
    return (
      <Screen backLabel={index > 0 ? "Anterior" : "Otra foto"} description={`Medicina ${index + 1} de ${items.length}`} hideSettings key={index} onBack={goBack} title="¿Está bien así?">
        <Review item={item} onStock={setStock} order={order} stock={stock} />
        {error ?? errorMessage ? <Notice>{error ?? errorMessage}</Notice> : null}
        {item.already_saved ? (
          <>
            <Button accessibilityLabel="Seguir" onPress={() => goNext()} size="lg" title={isLast ? "Terminar" : "Seguir"} />
            <Button accessibilityLabel="Es otra, guardarla" onPress={() => setItems(items.map((each) => (each === item ? { ...each, already_saved: false } : each)))} title="Es otra, guardarla" variant="inverse" />
          </>
        ) : (
          <>
            {item.schedule ? <Button accessibilityLabel="Sí, guardar" icon="checkmark" loading={isSaving} onPress={confirm} size="lg" title={isSaving ? "Guardando..." : "Sí, guardar"} /> : null}
            <Button accessibilityLabel={item.schedule ? "Cambiar algo" : "Poner las horas"} disabled={isSaving} icon="create-outline" onPress={() => setIsEditing(true)} size={item.schedule ? "md" : "lg"} title={item.schedule ? "Cambiar algo" : "Poner las horas"} variant={item.schedule ? "inverse" : "primary"} />
            <Button accessibilityLabel="No guardar esta" disabled={isSaving} onPress={() => goNext()} title="No guardar esta" variant="inverse" />
          </>
        )}
      </Screen>
    );
  }

  return (
    <Screen backLabel={order ? "Otra foto" : backLabel} hideSettings onBack={goBack} title="Leer una orden médica">
      {order ? <Reading order={order} /> : null}
      {!order && error ? <Notice>{error}</Notice> : null}
      {!order && !aiEnabled ? (
        <Surface style={styles.card}>
          <Text style={styles.body}>Para leerla, MediVoz envía la orden a un servicio de inteligencia artificial (OpenCode). MediVoz no guarda la foto.</Text>
          <Button accessibilityLabel="Permitir y seguir" onPress={() => updateSetting("aiEnabled", true)} size="lg" title="Permitir y seguir" />
        </Surface>
      ) : null}
      {!order && aiEnabled ? (
        <>
          <Surface style={styles.card}>
            <Text style={styles.body}>Pon la hoja completa sobre una mesa, con buena luz. MediVoz escribe las medicinas y tú revisas cada una antes de guardarla.</Text>
            <Button accessibilityLabel="Tomar una foto" icon="camera-outline" onPress={() => open(takePhoto)} size="lg" title="Tomar una foto" />
            <Button accessibilityLabel="Elegir una foto" icon="image-outline" onPress={() => open(pickPhoto)} title="Elegir una foto" variant="secondary" />
            <Button accessibilityLabel="Elegir un PDF" icon="document-outline" onPress={() => open(pickPdf)} title="Elegir un PDF" variant="secondary" />
          </Surface>
          <Text style={styles.note}>La orden se lee con inteligencia artificial (OpenCode). MediVoz no guarda la foto.</Text>
        </>
      ) : null}
    </Screen>
  );
}

const useStyles = makeStyles((theme) => ({
  flex: { flex: 1, gap: 2 },
  card: { boxShadow: theme.shadows.card, gap: theme.spacing.md, padding: theme.spacing.mdl },
  paper: { padding: theme.spacing.sm },
  paperContent: { gap: theme.spacing.sm },
  paperHint: { alignItems: "center", flexDirection: "row", gap: theme.spacing.sm, justifyContent: "center", minHeight: 32 },
  paperHintText: { ...theme.type.subhead, color: theme.colors.brand },
  photo: { height: 150, width: "100%" },
  photoLarge: { height: 520 },
  row: { alignItems: "center", flexDirection: "row", gap: theme.spacing.smd },
  pill: { alignItems: "center", backgroundColor: theme.colors.brandSoft, borderCurve: "continuous", borderRadius: theme.radius.sm, height: 68, justifyContent: "center", width: 68 },
  name: theme.type.title,
  detail: theme.type.subhead,
  body: { ...theme.type.body, flexShrink: 1 },
  written: { ...theme.type.subhead, fontStyle: "italic" },
  note: { ...theme.type.subhead, color: theme.colors.onCanvasMuted }
}));
