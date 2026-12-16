import React, { useRef, useState } from 'react';
import { Alert, Keyboard, KeyboardAvoidingView, ScrollView, StatusBar, StyleSheet, TextInput, Pressable, View, type ScrollViewInstance, type TextInputInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import type { SimulationParams } from './routeParams';
import Header from '../components/Header';
import AppButton from '../components/ui/AppButton';
import AppCard from '../components/ui/AppCard';
import AppText from '../components/ui/AppText';
import SectionHeader from '../components/ui/SectionHeader';
import { useKeyboardVisible } from '../components/ui/useKeyboardVisible';
import { useScrollToFocusedInput } from '../components/ui/useScrollToFocusedInput';
import type { Theme } from '../theme/theme';
import { useTheme } from '../theme/ThemeProvider';
import { CITY_POPULATION, MAX_POPULATION, MIN_POPULATION, isValidPopulation } from '../simulation/simulationEngine';
import type { City } from '../simulation/simulationEngine';
const missions = [
  {
    id: "vacina",
    badge: "MISSÃO 01",
    title: "A vacina salva vidas?",
    description: "Teste com e sem vacina e compare os resultados.",
    heading: "Uma doença chegou à cidade. O que você faz?",
    body: "Um estudante da sua escola chegou gripado. Nos próximos dias, mais colegas começam a faltar. Você é o responsável pela saúde da cidade — decide: vacinar, exigir máscaras, pedir distanciamento... ou não fazer nada?",
    hypothesis: "Cidades que vacinam a população têm menos mortes do que cidades que não vacinam, mesmo com o mesmo vírus.",
    tone: 'accent',
  },
  {
    id: "mascara",
    badge: "MISSÃO 02",
    title: "Máscara ou distanciamento?",
    description: "Qual medida evita mais mortes quando usada sozinha?",
    heading: "O prefeito te ligou. Você tem verba para uma só medida.",
    body: "Há casos confirmados na cidade. O orçamento é limitado — só dá para uma medida. O que salva mais vidas: obrigar máscara em lugares públicos ou pedir que as pessoas fiquem em casa?",
    hypothesis: "O distanciamento social evita mais mortes do que o uso de máscara quando apenas uma dessas medidas é adotada.",
    tone: 'warning',
  },
  {
    id: "sem-intervencao",
    badge: "MISSÃO 03",
    title: "O que acontece sem nenhuma ação?",
    description: "Veja o impacto simulado quando ninguém toma nenhuma medida.",
    heading: "O pior cenário. Sem vacina, sem máscara, sem nada.",
    body: "Nenhuma vacina, máscara, distanciamento ou lockdown. O vírus se espalha livremente. Execute a simulação e veja os resultados simulados.",
    hypothesis: "Sem nenhuma medida de proteção, o número de infectados e de mortes tende a ser maior do que em um cenário com medidas de proteção.",
    tone: 'danger',
  },
  {
    id: "livre",
    badge: "MISSÃO 04",
    title: "Criar minha própria hipótese",
    description: "Você escolhe todas as variáveis e define o que quer testar.",
    heading: "Agora você é o cientista. O que você quer descobrir?",
    body: "Monte os dois cenários do zero. Escolha a taxa de transmissão, as medidas e a cidade. Antes de rodar, escreva o que você acha que vai acontecer — isso é uma hipótese científica.",
    hypothesis: "",
    tone: 'info',
  },
] as const;

const fmt = (n: number) => n.toLocaleString('pt-BR');
const cities: { id: City; name: string }[] = [
  { id: "igarassu", name: "Igarassu" },
  { id: "goiana", name: "Goiana" },
  { id: "itapissuma", name: "Itapissuma" },
  { id: "itamaraca", name: "Itamaracá" },
  { id: "aracoiaba", name: "Araçoiaba" },
];
/** Identificador da opção em que o usuário define nome e habitantes. */
export const CUSTOM_CITY_ID = "ficticia";
const NAME_MAX_LENGTH = 40;
/** Aceita "50000", "50.000" ou "50 000". */
const parsePopulation = (text: string) => { const digits = text.replace(/[.\s]/g, ''); return /^\d+$/.test(digits) ? Number(digits) : NaN; };

type Section = 'missions' | 'investigation' | 'city';
export default function MissionScreen() {
  const { theme, resolvedMode } = useTheme();
  const { colors } = theme;
  const styles = React.useMemo(() => createStyles(theme), [theme]);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const cityNameRef = useRef<TextInputInstance>(null);
  const populationRef = useRef<TextInputInstance>(null);
  const onInputFocus = useScrollToFocusedInput(scrollRef);
  const keyboardVisible = useKeyboardVisible();
  const hypothesisRef = useRef<TextInputInstance>(null);
  /** Posição de cada seção dentro da rolagem, para os atalhos entre elas. */
  const sectionY = useRef<Record<Section, number>>({ missions: 0, investigation: 0, city: 0 });
  /** Etapa atual: define os botões do rodapé. */
  const [step, setStep] = useState<Section>('missions');
  const goToSection = (section: Section) => {
    setStep(section);
    scrollRef.current?.scrollTo({ y: sectionY.current[section], animated: true });
  };
  const onCityFieldFocus = () => { setStep('city'); onInputFocus(); };
  const [selectedMission, setSelectedMission] = useState("vacina");
  // Escolher uma missão leva direto à hipótese dela.
  const selectMission = (id: string) => {
    setSelectedMission(id);
    // A missão livre abre o teclado: na primeira vez o campo é montado com autoFocus;
    // o focus() cobre o caso de ela já estar selecionada.
    if (id === 'livre') hypothesisRef.current?.focus();
    else Keyboard.dismiss();
    goToSection('investigation');
  };
  const [selectedCity, setSelectedCity] = useState("igarassu");
  const selectCustomCity = () => {
    setSelectedCity(CUSTOM_CITY_ID);
    setStep('city');
    // Na primeira vez o campo é montado com autoFocus; aqui, se a opção já estava selecionada.
    cityNameRef.current?.focus();
  };
  const [customHypothesis, setCustomHypothesis] = useState("");
  const [customName, setCustomName] = useState("");
  const [customPopulation, setCustomPopulation] = useState("");
  const isCustom = selectedCity === CUSTOM_CITY_ID;

  const mission = missions.find(
    (item) => item.id === selectedMission
  )!;

  const presetCity = cities.find((item) => item.id === selectedCity);
  const city = isCustom
    ? { id: CUSTOM_CITY_ID, name: customName.trim() || "Cidade fictícia", population: parsePopulation(customPopulation) }
    : { id: presetCity!.id, name: presetCity!.name, population: CITY_POPULATION[presetCity!.id] };

  function startSimulation() {
  if (
    selectedMission === "livre" &&
    !customHypothesis.trim()
  ) {
    Alert.alert(
      "Hipótese necessária",
      "Escreva sua hipótese antes de continuar."
    );
    return;
  }
  if (isCustom && !customName.trim()) {
    Alert.alert("Nome necessário", "Dê um nome para a sua cidade fictícia.");
    return;
  }
  if (isCustom && !isValidPopulation(city.population)) {
    Alert.alert(
      "Número de habitantes inválido",
      `Digite um número inteiro entre ${fmt(MIN_POPULATION)} e ${fmt(MAX_POPULATION)}.`
    );
    return;
  }

  router.push({ pathname: "/simulation", params: {
    missionId: mission.id,
    missionTitle: mission.title,
    cityId: city.id,
    cityName: city.name,
    population: String(city.population),
    hypothesis:
      selectedMission === "livre"
        ? customHypothesis.trim()
        : mission.hypothesis,
  } satisfies SimulationParams });
}

  return (
    <View style={styles.container}>
      <StatusBar barStyle={resolvedMode === 'dark' ? 'light-content' : 'dark-content'} />
      <Header />
      <KeyboardAvoidingView behavior="padding" style={styles.scroll}>
      <ScrollView ref={scrollRef} style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <SectionHeader eyebrow="LABORATÓRIO VIRTUAL" title="Escolha seu desafio" description="Explore como diferentes medidas afetam a propagação de doenças." />
        <View onLayout={e => { sectionY.current.missions = e.nativeEvent.layout.y; }}>
          <SectionHeader eyebrow="01 · MISSÃO" title="O que você quer investigar?" />
        </View>
        <View style={styles.stack}>
          {missions.map(item => {
            const selected = selectedMission === item.id;
            return <Pressable key={item.id} accessibilityRole="button" accessibilityState={{selected}} onPress={() => selectMission(item.id)}>
              <AppCard selected={selected} style={[styles.mission, { borderColor: selected ? colors.accent : colors.controlBorder }]}>
                <View style={styles.row}><AppText variant="caption" tone={item.tone} style={styles.badge}>{item.badge}</AppText><AppText variant="caption" tone={selected?'accent':'muted'}>{selected?'✓ Selecionada':'○'}</AppText></View>
                <AppText variant="button">{item.title}</AppText>
                <AppText variant="caption" tone="muted">{item.description}</AppText>
              </AppCard>
            </Pressable>;
          })}
        </View>
        <View onLayout={e => { sectionY.current.investigation = e.nativeEvent.layout.y; }}>
          <SectionHeader eyebrow="02 · INVESTIGAÇÃO" title="Entenda o desafio" />
        </View>
        <AppCard style={styles.stack}>
          <AppText variant="section">{mission.heading}</AppText>
          <AppText>{mission.body}</AppText>
          <View style={styles.hypothesis}>
            <AppText variant="caption" tone="accent">HIPÓTESE CIENTÍFICA</AppText>
            {selectedMission === 'livre' ? <TextInput ref={hypothesisRef} autoFocus accessibilityLabel="Sua hipótese científica" multiline style={styles.input} placeholder="O que você acha que vai acontecer?" placeholderTextColor={colors.muted} value={customHypothesis} onChangeText={setCustomHypothesis} onFocus={() => { setStep('investigation'); onInputFocus(); }} /> : <AppText>{mission.hypothesis}</AppText>}
          </View>
        </AppCard>
        <View onLayout={e => { sectionY.current.city = e.nativeEvent.layout.y; }}>
          <SectionHeader eyebrow="03 · MUNICÍPIO" title="Onde vamos simular?" description="População utilizada no modelo." />
        </View>
        <View style={styles.grid}>
          {cities.map(item => {
            const selected = selectedCity === item.id;
            return <Pressable key={item.id} style={styles.city} accessibilityRole="button" accessibilityState={{selected}} onPress={() => { setSelectedCity(item.id); setStep('city'); }}>
              <AppCard selected={selected} style={[styles.cityCard, { borderColor: selected ? colors.accent : colors.controlBorder }]}>
                <AppText variant="button" tone={selected?'accent':'text'}>{item.name}{selected?' ✓':''}</AppText>
                <AppText variant="caption" tone="muted">{fmt(CITY_POPULATION[item.id])} hab.</AppText>
              </AppCard>
            </Pressable>;
          })}
          <Pressable style={styles.city} accessibilityRole="button" accessibilityLabel="Cidade fictícia: escolher nome e habitantes" accessibilityState={{selected:isCustom}} onPress={selectCustomCity}>
            <AppCard selected={isCustom} style={[styles.cityCard, { borderColor: isCustom ? colors.accent : colors.controlBorder }]}>
              <AppText variant="button" tone={isCustom?'accent':'text'}>Cidade fictícia{isCustom?' ✓':''}</AppText>
              <AppText variant="caption" tone="muted">Você escolhe</AppText>
            </AppCard>
          </Pressable>
        </View>
        {isCustom && <AppCard style={styles.stack}>
          <AppText variant="caption" tone="accent">SUA CIDADE</AppText>
          <AppText variant="caption" tone="muted">Nome da cidade</AppText>
          <TextInput ref={cityNameRef} autoFocus accessibilityLabel="Nome da cidade fictícia" style={styles.field} placeholder="Ex.: Vila Esperança" placeholderTextColor={colors.muted} value={customName} onChangeText={setCustomName} maxLength={NAME_MAX_LENGTH} autoCapitalize="words" returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => populationRef.current?.focus()} onFocus={onCityFieldFocus} />
          <AppText variant="caption" tone="muted">Número de habitantes ({fmt(MIN_POPULATION)} a {fmt(MAX_POPULATION)})</AppText>
          <TextInput ref={populationRef} onFocus={onCityFieldFocus} accessibilityLabel="Número de habitantes da cidade fictícia" style={styles.field} placeholder="Ex.: 50000" placeholderTextColor={colors.muted} value={customPopulation} onChangeText={setCustomPopulation} keyboardType="number-pad" maxLength={9} />
          {customPopulation.trim() !== '' && !isValidPopulation(city.population)
            ? <AppText variant="caption" tone="danger" accessibilityLiveRegion="polite">Digite um número inteiro entre {fmt(MIN_POPULATION)} e {fmt(MAX_POPULATION)}.</AppText>
            : <AppText variant="caption" tone="muted">Cada habitante vira um quadrado na grade. Cidades maiores levam mais tempo para simular.</AppText>}
        </AppCard>}
        <AppText variant="caption" tone="muted">Modelo educacional. Os resultados não são previsões epidemiológicas reais.</AppText>
      </ScrollView>
      <SafeAreaView edges={keyboardVisible ? [] : ['bottom']} style={styles.footer}>
        <AppText variant="caption" tone="muted">{mission.badge} · {city.name}</AppText>
        {step === 'investigation'
          ? <View style={styles.footerActions}>
              <AppButton variant="secondary" label="← Missões" accessibilityLabel="Voltar para as missões" onPress={() => { Keyboard.dismiss(); goToSection('missions'); }} />
              <AppButton label="Escolher cidade →" style={styles.footerMain} onPress={() => { Keyboard.dismiss(); goToSection('city'); }} />
            </View>
          : <AppButton label="Começar simulação →" onPress={startSimulation} />}
      </SafeAreaView>
      </KeyboardAvoidingView>
    </View>
  );
}
function createStyles({ colors, spacing, radius, layout }: Theme) {
  return StyleSheet.create({
  container:{flex:1,backgroundColor:colors.background}, scroll:{flex:1},
  content:{padding:layout.screenPadding,gap:spacing.lg,paddingBottom:spacing.xl},
  badge:{fontWeight:'700'},
  stack:{gap:spacing.sm}, mission:{gap:spacing.xs},
  row:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:spacing.sm},
  hypothesis:{backgroundColor:colors.selectedSurface,borderRadius:radius.md,padding:spacing.md,gap:spacing.sm},
  field:{backgroundColor:colors.surface,color:colors.text,fontSize:14,minHeight:layout.minTouchTarget,borderWidth:1,borderColor:colors.controlBorder,borderRadius:radius.sm,paddingHorizontal:spacing.sm},
  input:{backgroundColor:colors.surface,color:colors.text,fontSize:14,minHeight:96,textAlignVertical:'top',borderWidth:1,borderColor:colors.controlBorder,borderRadius:radius.sm,padding:spacing.sm},
  grid:{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',rowGap:spacing.sm},
  city:{width:'48.5%'},cityCard:{minHeight:76,padding:spacing.md,justifyContent:'center',gap:spacing.xs},
  footerActions:{flexDirection:'row',gap:spacing.sm},footerMain:{flex:1},
  footer:{backgroundColor:colors.surface,borderTopWidth:1,borderTopColor:colors.border,paddingHorizontal:layout.screenPadding,paddingTop:spacing.sm,paddingBottom:spacing.sm,gap:spacing.sm},
});
}
