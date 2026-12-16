<div align="center">

# PeriferiaLab — Simulador de Pandemia

**Laboratório virtual de experimentação epidemiológica**

![Expo](https://img.shields.io/badge/Expo-SDK%2058-000020?logo=expo)
![React Native](https://img.shields.io/badge/React%20Native-0.88.2-61DAFB?logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178C6?logo=typescript&logoColor=white)
![Python](https://img.shields.io/badge/Python-Backend-3776AB?logo=python&logoColor=white)
![Versão](https://img.shields.io/badge/versão-1.0.0-238636)

Aplicativo educacional para explorar a propagação de doenças infecciosas e compreender os efeitos de medidas de prevenção por meio de simulações interativas.

</div>

## Sumário

- [Sobre o projeto](#sobre-o-projeto)
- [Funcionalidades](#funcionalidades)
- [Missões](#missões)
- [Populações](#populações)
- [Modelo epidemiológico](#modelo-epidemiológico)
- [Arquitetura](#arquitetura)
- [Tecnologias](#tecnologias)
- [Estrutura do repositório](#estrutura-do-repositório)
- [Instalação e execução](#instalação-e-execução)
- [Qualidade e desempenho](#qualidade-e-desempenho)
- [Limitações](#limitações)
- [Contribuição](#contribuição)
- [Licença](#licença)

## Sobre o projeto

O PeriferiaLab é um simulador de pandemia voltado à aprendizagem e à experimentação de conceitos epidemiológicos. O projeto mobile tem como referência o Simulador-Facepe, originalmente estruturado com uma interface web e um motor Random Walk em Python.

A versão mobile utiliza um modelo SEIRD executado diretamente no dispositivo. O objetivo é permitir que estudantes explorem hipóteses, alterem parâmetros e comparem os resultados de diferentes estratégias de enfrentamento de uma epidemia, sem depender de uma API para realizar os cálculos.

## Funcionalidades

- Quatro missões educacionais com comparação entre cenários A e B.
- Seleção de municípios e criação de cidades fictícias.
- Perfis epidemiológicos de COVID-19 simplificada, influenza simplificada e doença fictícia.
- Configuração de vacinação, máscaras, distanciamento e lockdown.
- Simulação de até 52 semanas, com evolução diária e registros semanais.
- Visualização espacial dos estados epidemiológicos, reprodução temporal e ampliação da grade.
- Gráficos comparativos e indicadores de resultados.
- Semente aleatória configurável para reproduzir experimentos.
- Acompanhamento do progresso e cancelamento da execução.
- Temas claro, escuro e conforme o sistema.
- Motor local capaz de realizar simulações sem conexão com o backend.

## Missões

| Missão | Experimento |
| --- | --- |
| 01 — Vacinação | Comparar cenários sem vacinação e com vacinação. |
| 02 — Máscara × distanciamento | Comparar os efeitos dessas duas medidas preventivas. |
| 03 — Sem ação | Comparar a ausência de medidas com a aplicação conjunta de intervenções. |
| 04 — Livre | Explorar configurações e comparar cenários personalizados. |

## Populações

As populações abaixo são os valores adotados pelo código do simulador; não representam necessariamente estimativas demográficas atualizadas.

| Município | Habitantes |
| --- | ---: |
| Igarassu | 115.196 |
| Goiana | 81.055 |
| Itapissuma | 27.749 |
| Itamaracá | 24.540 |
| Araçoiaba | 19.243 |

Na opção **Cidade fictícia**, é possível definir um nome de até 40 caracteres e uma população inteira entre 100 e 200.000 habitantes.

## Modelo epidemiológico

O motor utiliza uma abordagem estocástica individual baseada no modelo **SEIRD**. Cada pessoa ocupa uma posição em uma grade e possui um estado epidemiológico.

```mermaid
flowchart LR
    S[Suscetível] --> E[Exposto]
    E --> I[Infectado]
    I --> R[Recuperado]
    I --> D[Falecido]
    R -->|Perda de imunidade| S
```

| Estado | Descrição |
| --- | --- |
| S — Suscetível | Pessoa que pode adquirir a infecção. |
| E — Exposto | Pessoa infectada em período de incubação. |
| I — Infectado | Pessoa capaz de transmitir a doença. |
| R — Recuperado | Pessoa recuperada com imunidade temporária. |
| D — Falecido | Pessoa que morreu em decorrência da doença simulada. |

A cada dia, os infectados podem transmitir a doença aos vizinhos da grade e a residentes selecionados aleatoriamente. Por padrão, são considerados até oito vizinhos e dois contatos de mobilidade por dia. As transições são probabilísticas; os tempos de incubação, infecção e imunidade representam parâmetros médios, não prazos fixos.

### Perfis de doença

| Perfil | Incubação média | Período infeccioso médio | Risco de óbito por episódio | Imunidade média | Transmissão por contato |
| --- | ---: | ---: | ---: | ---: | ---: |
| COVID-19 simplificada | 4 dias | 7 dias | 0,5% | 180 dias | 4% |
| Influenza simplificada | 2 dias | 5 dias | 0,05% | 180 dias | 4,5% |
| Doença fictícia | 5 dias | 10 dias | 2% | 120 dias | 6% |

> **Atenção:** os parâmetros são ilustrativos e educacionais, não estimativas clínicas calibradas.

### Intervenções

| Medida | Representação no motor |
| --- | --- |
| Vacinação | Reduz probabilisticamente a infecção e o risco de óbito durante a proteção vacinal. |
| Máscaras | Reduzem a probabilidade de transmissão por contato. |
| Distanciamento | Reduz o fator efetivo de contato. |
| Lockdown | Reduz o fator efetivo de contato. |

O motor considera intensidade, eficácia e período de aplicação das medidas. Distanciamento e lockdown combinam-se pelo maior efeito de redução, não pela soma. A vacinação é representada separadamente dos cinco estados epidemiológicos.

### Reprodutibilidade

Os cenários de uma comparação compartilham população, duração e semente. Quando nenhuma semente é informada, o motor gera uma automaticamente. A semente utilizada é exibida nos resultados. Para reproduzir um experimento, mantenha também a versão do motor e todos os parâmetros originais.

## Arquitetura

```mermaid
flowchart TD
    U[Usuário] --> M[Tela de missões]
    M --> C[Configuração dos cenários]
    C --> E[Motor SEIRD local em TypeScript]
    E --> A[Cenário A]
    E --> B[Cenário B]
    A --> R[Resultados comparativos]
    B --> R
    R --> G[Grades espaciais e gráficos]
    P[Backend Python / FastAPI] --> W[Uso independente em integração web]
```

O Expo Router organiza a navegação. O motor TypeScript é independente da interface e retorna séries semanais e quadros espaciais. O backend Python permanece no repositório para uso independente; ele não é necessário para executar o aplicativo mobile.

## Tecnologias

| Tecnologia | Finalidade |
| --- | --- |
| React 19.3 / React Native 0.88.2 | Interface mobile |
| Expo SDK 58 | Ambiente de desenvolvimento |
| Expo Router | Navegação baseada em arquivos |
| TypeScript 6.0 | Tipagem e motor de simulação |
| React Native SVG | Grades espaciais e gráficos |
| AsyncStorage | Armazenamento local de preferências |
| ESLint | Análise estática |
| Python / FastAPI | Backend independente baseado em Random Walk |

## Estrutura do repositório

```text
simulador_de_pandemia/
├── backend/
│   ├── api.py
│   ├── randomWalk.py
│   └── requirements.txt
├── mobile/
│   ├── assets/
│   ├── src/
│   │   ├── app/                 # Rotas e layout
│   │   ├── components/          # Gráficos, grades e configurações
│   │   │   └── ui/              # Componentes reutilizáveis
│   │   ├── screens/             # Missões e laboratório
│   │   ├── simulation/          # Motor SEIRD e perfis de doença
│   │   └── theme/               # Temas e preferências
│   ├── app.json
│   ├── package.json
│   ├── package-lock.json
│   └── tsconfig.json
├── AGENTS.md
├── LICENSE
├── LOG_REVISAO.md
└── README.md
```

## Instalação e execução

### Pré-requisitos

- Git.
- Node.js e npm em versões compatíveis com o Expo SDK 58.
- Expo Go compatível com o SDK do projeto ou ambiente de desenvolvimento nativo adequado.
- Celular Android/iOS ou emulador/simulador compatível.

### Aplicativo mobile

```bash
git clone https://github.com/RodriguesClaudiane/simulador_de_pandemia.git
cd simulador_de_pandemia/mobile
npm ci
npm start
```

Abra o Expo Go e leia o QR Code apresentado pelo servidor de desenvolvimento. Para conexão pela rede local, mantenha computador e celular na mesma rede.

Se necessário, utilize outra porta ou conexão por túnel:

```bash
npx expo start --port 8082
# Alternativa de conexão
npx expo start --tunnel
```

A conexão com o servidor de desenvolvimento é necessária para carregar o app durante o desenvolvimento; os cálculos epidemiológicos não utilizam a rede.

Com o ambiente nativo configurado, também estão disponíveis:

```bash
npm run android
npm run ios
```

O simulador iOS local exige macOS e Xcode. A execução em iOS deve ser validada no ambiente de destino.

### Backend (opcional)

Em outro terminal, a partir da raiz do repositório:

```bash
cd backend
python -m venv .venv
```

Ative o ambiente virtual:

```bash
# Windows — Git Bash
source .venv/Scripts/activate
# Linux / macOS
source .venv/bin/activate
```

```bash
python -m pip install -r requirements.txt
python -m uvicorn api:app --reload
```

A API estará disponível, por padrão, em `http://127.0.0.1:8000`, com documentação interativa em `/docs`. O endpoint `POST /simulate` utiliza o motor Python, distinto do SEIRD mobile.

## Qualidade e desempenho

Execute na pasta `mobile/`:

```bash
npx tsc --noEmit
npm run lint
npx expo-doctor
npx expo export --platform android
```

A revisão registrada em [LOG_REVISAO.md](LOG_REVISAO.md) relata verificações de tipagem, lint, compatibilidade do Expo, exportação Android, conservação da população e validação de entradas do backend.

Entre as otimizações implementadas estão listas de indivíduos ativos, agendamento da perda de imunidade, uso de arrays tipados e agrupamento visual de células em grades grandes. O agrupamento afeta apenas a representação visual, não as contagens epidemiológicas.

Em um benchmark documentado em Node.js sem JIT, a comparação em Igarassu durante 52 semanas passou de 17,4 s para 3,2 s. Esses números não equivalem a medições em aparelhos físicos com Hermes.

## Limitações

- O simulador é uma ferramenta educacional, não um instrumento de diagnóstico, previsão clínica ou decisão de saúde pública.
- A grade é abstrata e não representa ruas, mapas ou deslocamentos reais dos municípios.
- Os perfis não são calibrados clinicamente; os resultados dependem dos parâmetros e da aleatoriedade.
- A personalização atual contempla nome e tamanho da população fictícia; não há estratificação individual por idade ou comorbidades no motor apresentado.
- O desempenho depende da população, duração, dispositivo e cenário. A compatibilidade deve ser testada nas plataformas de destino.

## Contribuição

Utilize a branch `main` atualizada como base para novas tarefas. Sugestão de fluxo:

```bash
git switch main
git pull --ff-only origin main
git switch -c feat/nome-da-funcionalidade
```

Após implementar e validar a alteração:

```bash
git add <arquivos-alterados>
git commit -m "feat: descreve a funcionalidade"
git push -u origin feat/nome-da-funcionalidade
```

Abra um Pull Request para revisão antes da integração. Evite versionar `node_modules`, caches, ambientes virtuais e credenciais. Consulte também as orientações em [AGENTS.md](AGENTS.md) e o histórico técnico em [LOG_REVISAO.md](LOG_REVISAO.md).

## Licença

Consulte os termos de licenciamento em [LICENSE](LICENSE) e [mobile/LICENSE](mobile/LICENSE).

---

<div align="center">

**PeriferiaLab** · Tecnologia e educação em epidemiologia

</div>
