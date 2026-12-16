# Log de revisão do simulador — 10/12/2026

Revisão completa do código do simulador (`mobile/` e `backend/`), usando como base o projeto de referência `Simulador-Facepe` (API FastAPI + modelo Random Walk + front-end web em React/Vite).

Branch: `feat/review`. Nenhum commit foi feito: todas as alterações estão na árvore de trabalho.

---

## 1. Comparação com o projeto de referência

| Aspecto | Simulador-Facepe (referência) | Este projeto (mobile) |
|---|---|---|
| Plataforma | Web (Vite) + API Python | App Expo/React Native (SDK 58) |
| Motor | Random Walk no servidor (saudável/doente/morto/imune) | SEIRD local no aparelho, sem HTTP |
| Missões | 01 Vacina, 02 Máscara × distanciamento, 03 Sem ação, 04 Livre | Mesmas 4 missões, mesmos textos |
| Cidades | Igarassu, Goiana, Itapissuma, Itamaracá, Araçoiaba | Mesmas cidades e populações |
| Coeficientes | Máscara 18%, distanciamento 30%, lockdown 60% | Mesmos valores padrão |
| Comparação | Cenário 1 sem proteção × Cenário 2 com medidas | Cenário A × Cenário B, conforme a missão |

O app mantém a estrutura de missões, cidades e coeficientes da referência. A diferença principal (motor SEIRD local em vez da API) é uma decisão de projeto anterior a esta revisão e foi mantida.

**Bug encontrado na referência (já corrigido aqui):** em `Simulador-Facepe/backend/api.py`, o endpoint `/simulate` não repassa `masks_adherence`, `distancing_intensity` e `lockdown_intensity` ao cenário 2. Como os valores padrão são 0, máscara, distanciamento e lockdown **não têm nenhum efeito** na referência. O `backend/api.py` deste repositório já repassa esses campos.

---

## 2. Erros encontrados e corrigidos

### 2.1 Travamento na grade espacial (crítico)
- **Arquivo:** `mobile/src/components/SpatialSimulation.tsx`
- **Problema:** cada grade era desenhada célula a célula. No pico da epidemia em Igarassu (115.196 habitantes), isso gerava **~62 mil subcaminhos SVG (~950 KB de texto) por grade**. São duas grades, redesenhadas a cada 300–700 ms durante a reprodução. Em celular, isso trava a interface ou derruba o app.
- **Correção:** novo módulo `mobile/src/components/gridPaths.ts`:
  - desenha só a janela visível na ampliação escolhida;
  - quando a janela é maior que 110 quadrados de largura, agrupa blocos de habitantes (ex.: 4×4 na ampliação 1×) e mostra o estado mais grave do bloco (infectado > exposto > óbito > recuperado > suscetível), para que focos pequenos continuem visíveis;
  - a legenda explica o agrupamento e indica que, ampliando, cada quadrado volta a ser uma pessoa.
- **Resultado medido:** pior caso caiu de ~950 mil para ~66 mil caracteres (≈15× menor), gerado em menos de 8 ms. As contagens e a tabela continuam usando a população inteira.

### 2.2 Erros de lint no player da grade
- **Arquivo:** `SpatialSimulation.tsx`
- **Problema:** dois `setState` síncronos dentro de `useEffect` (regra `react-hooks/set-state-in-effect`). Isso causava renderizações em cascata ao trocar de resultado e ao chegar à última semana.
- **Correção:** o estado "reproduzindo" passou a ser derivado (`isPlaying = playing && index < last`). O effect de reinício foi removido: ele era redundante, porque a tela já desmonta o componente antes de cada nova execução.

### 2.3 Tema "Sistema" não seguia o aparelho
- **Arquivo:** `mobile/app.json`
- **Problema:** `"userInterfaceStyle": "light"` faz `useColorScheme()` sempre retornar `light`. A opção de tema "Sistema" nunca ativava o modo escuro.
- **Correção:** `"userInterfaceStyle": "automatic"`.

### 2.4 Fundo escuro fixo na navegação
- **Arquivo:** `mobile/src/navigation/AppNavigator.tsx`
- **Problema:** `contentStyle.backgroundColor` estava fixo em `#0D1117`, o que causava um "flash" escuro nas transições do tema claro.
- **Correção:** usa `theme.colors.background`.

### 2.5 Faltava `SafeAreaProvider`
- **Arquivo:** `mobile/App.tsx`
- **Problema:** o app usa `SafeAreaView` de `react-native-safe-area-context`, mas não tinha o provider na raiz, como a biblioteca exige.
- **Correção:** o app foi envolvido em `<SafeAreaProvider>`.

### 2.6 Semana final podia ficar antes da inicial
- **Arquivo:** `mobile/src/screens/SimulationScreen.tsx`
- **Problema:** era possível escolher, por exemplo, início na semana 10 e fim na semana 2. O motor tratava o caso, mas a interface mostrava um período inválido.
- **Correção:** só são oferecidas semanas finais ≥ semana inicial. Ao mover o início para depois do fim, o fim passa a ser a duração total.

### 2.7 Rótulo genérico na Missão 01
- **Arquivo:** `SimulationScreen.tsx`
- **Correção:** o cenário B da missão "A vacina salva vidas?" agora se chama "Com vacinação" (antes era "Com intervenção").

### 2.8 Pico "0 · semana 1" nos gráficos
- **Arquivo:** `mobile/src/components/SimulationCharts.tsx`
- **Problema:** quando um cenário não tinha infectados nas amostras, o gráfico mostrava "0 · semana 1".
- **Correção:** agora mostra "Sem infectados nas amostras", como a tela de Resultados.

### 2.9 Código sem uso
- **Arquivo:** `SimulationScreen.tsx`
- **Correção:** removida a função `set`, que não era usada (aviso do lint).

### 2.10 Dependências fora da versão do SDK 58
- **Arquivos:** `mobile/package.json`, `mobile/package-lock.json`, `mobile/app.json`
- **Problema:** o `expo-doctor` indicou 4 pacotes incompatíveis.
- **Correção:** `npx expo install --fix`:
  - `expo` 58.0.26 → ~58.1.2
  - `react-native` 0.88.1 → 0.88.2
  - `react-native-screens` 4.30.1 → ~4.31.0
  - `expo-status-bar` 58.0.5 → ~58.0.6

  O comando também adicionou o plugin `expo-status-bar` ao `app.json`.

### 2.11 Backend sem validação de entrada
- **Arquivo:** `backend/api.py`
- **Problema:** nenhum limite nos parâmetros. Um pedido com `weeks=100000` gerava uma resposta gigantesca, porque a grade inteira é enviada a cada semana. Também eram aceitos cidade inexistente (que caía silenciosamente em 4.900 habitantes), porcentagens acima de 100% e período com fim antes do início.
- **Correção:** limites com `pydantic.Field`:
  - semanas entre 1 e 520;
  - frações entre 0 e 1;
  - validação de cidade;
  - validação de fim ≥ início para máscara, distanciamento e lockdown.

  Entradas inválidas agora retornam HTTP 422.

### 2.12 Lint não configurado
- **Problema:** o AGENTS.md exige `npx expo lint`, mas o projeto não tinha ESLint.
- **Correção:** o `expo lint` criou `mobile/eslint.config.js` e adicionou `eslint` e `eslint-config-expo` às devDependencies.

---

## 3. Alterações pré-existentes revisadas

A árvore de trabalho já tinha mudanças não commitadas quando a revisão começou. Elas foram revisadas, testadas e mantidas:
- **Motor (`simulationEngine.ts`):**
  - contatos de mobilidade: 2 contatos aleatórios por dia, além dos 8 vizinhos da grade;
  - fator de transmissão aceito até 5×;
  - proteção vacinal de 365 dias;
  - nova função `runScenarioComparison`, que roda dois cenários com a mesma semente.
- **Perfis de doença (`diseaseProfiles.ts`):** transmissão recalibrada para o novo modelo de contatos.
- **Resultados e gráficos:** aviso de "ainda subindo, pico não alcançado".
- **Tela de simulação:** configuração por cenário A/B e comparações corretas das missões 02 e 03.

---

## 4. Verificação realizada

| Verificação | Resultado |
|---|---|
| `npx tsc --noEmit` | ✅ sem erros |
| `npx expo lint` | ✅ 0 erros, 8 avisos (ver seção 5) |
| `npx expo-doctor` | ✅ 20/20 verificações |
| `npx expo export --platform android` | ✅ bundle Hermes gerado (2,2 MB) |
| Motor executado em Node: Igarassu e Araçoiaba, sementes 12345, 1 e 2, missões 01–03 | ✅ resultados coerentes (tabela abaixo) |
| Geração da grade: ampliações 1×, 2×, 4× e 8× | ✅ casos iniciais visíveis no centro e última linha incompleta tratada |
| Backend com `TestClient` do FastAPI: `/`, `/simulate` válido e 4 pedidos inválidos | ✅ 200 nos válidos, 422 nos inválidos |

Exemplo (Igarassu, semente 12345, 52 semanas, COVID simplificada):

| Missão | Cenário A | Cenário B |
|---|---|---|
| 01 Vacina | 583 óbitos, pico 13.852 (sem. 23) | 7 óbitos |
| 02 Máscara × distanciamento | 567 óbitos (máscara) | 453 óbitos (distanciamento) |
| 03 Sem ação × todas as medidas | 583 óbitos | 0 óbitos |

Com algumas sementes, o surto se extingue cedo no cenário com medidas. Isso é efeito esperado do sorteio aleatório, não um erro.

**Não foi verificado:** o app não foi aberto em aparelho físico nem em emulador. O desempenho do motor no Hermes, que não tem JIT, não foi medido. Em Node, uma comparação completa em Igarassu leva de 1,5 a 2,5 s. No celular deve ser mais lento, mas a interface mostra o progresso e permite cancelar.

---

## 5. Segunda rodada: pendências resolvidas com foco em desempenho

Critério pedido: decidir cada pendência pelo melhor desempenho possível.

### 5.1 Motor de simulação ~5,4× mais rápido sem JIT
O React Native roda JavaScript no Hermes, que não tem JIT. Para medir algo parecido, usei `node --jitless`, que roda só o interpretador do V8. Cenário medido: uma comparação completa em Igarassu, 52 semanas.

| Versão | Sem JIT (≈ celular) | Com JIT |
|---|---|---|
| Antes | **17,4 s** | 1,52 s |
| Depois | **3,2 s** | 0,41 s |

O que mudou em `mobile/src/simulation/simulationEngine.ts`:
1. **Lista de ativos:** o loop diário percorre só expostos e infectados, em vez dos 115 mil habitantes. A ordem de processamento não altera o resultado, porque todo sorteio é indexado por (dia, pessoa, evento).
2. **Perda de imunidade agendada:** antes, cada recuperado sorteava todo dia se perdia a imunidade. Agora a duração é sorteada uma única vez, na recuperação, com a mesma distribuição geométrica (média = `immunityDays`), e a pessoa volta a suscetível no dia agendado.
3. **Sorteio embutido no trecho mais executado:** a parte do hash que depende do dia e da pessoa é pré-calculada. Os valores sorteados são idênticos aos da função `draw()`; o hash da saída confirmou isso.
4. **Menos pausas para a interface:** a cada ~50 ms de cálculo, em vez de 12 ms e de toda semana. Cada pausa tem custo fixo, e 50 ms ainda mantém o progresso e o botão Cancelar responsivos.

**Equivalência estatística** (Araçoiaba, 12 sementes, média antes → depois):

| Doença | Óbitos sem medidas | Pico de infectados | Óbitos com vacina |
|---|---|---|---|
| COVID | 98 → 98 | 2.103 → 2.101 | 11 → 11 |
| Fictícia | 903 → 883 | 5.505 → 5.506 | 347 → 338 |

Com a mesma semente, os números individuais mudam um pouco em relação à versão anterior, porque o sorteio da imunidade mudou. As médias são as mesmas, dentro da variação aleatória.

### 5.2 Player da grade sem recontagem por quadro
`SpatialSimulation.tsx` recontava os 115 mil habitantes de cada grade a cada quadro da reprodução. Agora as contagens vêm das séries semanais que o motor já registra; só o quadro inicial é contado, uma única vez.

### 5.3 Migração para Expo Router (exigência do AGENTS.md)
O Expo Router usa o mesmo native-stack do React Navigation, então o desempenho em execução é equivalente. A migração seguiu a documentação do SDK 58:
- instalados `expo-router`, `expo-linking` e `expo-constants`;
- `package.json`: `"main": "expo-router/entry"`. Saíram `@react-navigation/native` e `@react-navigation/native-stack` como dependências diretas, porque o Expo Router não aceita mais imports diretos deles no código do app;
- `app.json`: `scheme: "periferialab"`, plugin `expo-router` e nome do app "PeriferiaLab";
- rotas novas: `src/app/_layout.tsx` (tema, tela de carregamento e Stack), `src/app/index.tsx` (missões) e `src/app/simulation.tsx` (simulação);
- removidos `App.tsx`, `index.ts` e `src/navigation/`. O `SafeAreaProvider` agora vem do Expo Router;
- as telas usam `router.push`, `router.back` e `useLocalSearchParams`. Os tipos dos parâmetros estão em `src/screens/routeParams.ts`.

### 5.4 Outras pendências
- **Avisos de lint:** removidos os exports nomeados duplicados dos componentes de `ui/`. O lint agora fica totalmente limpo (0 erros, 0 avisos).
- **`backend/randomWalk_original.py`:** removido, era uma cópia idêntica de `randomWalk.py`.
- **Backend × motor local:** o app continua com o motor local. É mais rápido (sem rede e sem trafegar a grade inteira por semana), funciona offline, e o backend em Python itera objetos célula a célula. O backend continua no repositório, já validado, para quem usar a versão web.
- **Semente:** agora vem vazia por padrão, e cada execução sorteia uma semente nova. A semente usada aparece em Resultados; digitá-la reproduz o resultado.

### 5.5 Verificação da segunda rodada

| Verificação | Resultado |
|---|---|
| `npx tsc --noEmit` | ✅ sem erros |
| `npx expo lint` (com cache limpo) | ✅ 0 erros, 0 avisos |
| `npx expo-doctor` | ✅ 20/20 |
| `npx expo export --platform android --clear` | ✅ bundle gerado (2,8 MB), com as duas telas e o layout |

### 5.6 Pendência que ficou com você
- **`node_modules/` e `.expo/` na raiz do repositório:** sobras do app Expo antigo, sem `package.json` correspondente. A exclusão foi bloqueada pelas permissões desta sessão. Elas não são necessárias: o bundle foi gerado sem problemas. Recomendo apagar, porque o Metro pode resolver pacotes de pastas acima de `mobile/` por engano. Comando: `rm -rf node_modules .expo`, rodado na raiz do repositório.
- **Teste em aparelho:** ainda não foi feito. Os tempos acima são aproximações, sem JIT, num desktop.

---

## 6. Nova funcionalidade: cidade fictícia (10/12/2026)

Na escolha de município, há agora a opção **"Cidade fictícia"**. O usuário define o **nome** (até 40 caracteres) e o **número de habitantes** (de 100 a 200.000).

- **Motor (`simulationEngine.ts`):** recebe `population` (número) em vez do identificador da cidade.
  - Limites em `MIN_POPULATION` e `MAX_POPULATION`, com validação em `isValidPopulation`.
  - O máximo (~2× Igarassu) mantém o tempo de cálculo e a memória do celular sob controle.
  - A validação de cada cenário agora vem antes da comparação de população, para dar a mensagem certa quando o valor é inválido.
- **Tela de missões (`MissionScreen.tsx`):**
  - novo cartão na grade de cidades, com campos de nome e habitantes;
  - aceita "50000", "50.000" ou "50 000";
  - mostra erro na hora quando o número sai do intervalo e bloqueia o início sem nome ou com número inválido.
- **Rota `/simulation`:** novo parâmetro `population`. As cidades reais continuam usando a população oficial.

Verificação:
- motor testado com 100, 101 (última linha da grade incompleta), 5.000 e 200.000 habitantes; a soma dos estados confere com a população em todos;
- 200 mil habitantes levam 0,68 s com JIT;
- valores inválidos (99, 200.001, 1,5, NaN) são recusados;
- typecheck, lint e bundle Android sem erros.

---

## 7. Arquivos alterados

```
backend/api.py                               validação de entrada
backend/randomWalk_original.py               removido (duplicado)
mobile/App.tsx, mobile/index.ts              removidos (substituídos por expo-router/entry)
mobile/src/navigation/                       removido (substituído por src/app/)
mobile/src/app/_layout.tsx                   novo: tema, carregamento e Stack
mobile/src/app/index.tsx                     novo: rota das missões
mobile/src/app/simulation.tsx                novo: rota da simulação
mobile/src/screens/routeParams.ts            parâmetros da rota (antigo navigation/types.ts)
mobile/app.json                              tema automático, plugins, scheme, nome
mobile/package.json, package-lock.json       SDK 58, expo-router, eslint; sem @react-navigation direto
mobile/eslint.config.js                      novo (gerado pelo expo lint)
mobile/src/simulation/simulationEngine.ts    motor otimizado (lista de ativos, imunidade agendada)
mobile/src/components/gridPaths.ts           novo (renderização otimizada da grade)
mobile/src/components/SpatialSimulation.tsx  usa gridPaths; contagens das séries; correções de lint
mobile/src/components/SimulationCharts.tsx   texto do pico sem infectados
mobile/src/components/ui/*.tsx               só export default
mobile/src/screens/MissionScreen.tsx         navegação com Expo Router; opção de cidade fictícia
mobile/src/screens/SimulationScreen.tsx      Expo Router; semana final ≥ inicial; rótulo; semente aleatória; população da rota
mobile/src/screens/routeParams.ts            parâmetro population (cidade fictícia)
LOG_REVISAO.md                               este arquivo
```
