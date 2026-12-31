# Control de Gastos 💸

App web personal para registrar ingresos, egresos, transferencias, deudas y gastos fijos,
ver resúmenes con gráficos y pedir consejos a la IA **DeepSeek** (solo con tu permiso).

## Arquitectura (fase 1: Netlify + Supabase)

```
Navegador (React + Vite)  ──►  Supabase (Postgres + Auth + RLS)
        │                          ▲
        └──►  Netlify Function /api/asesor ──► DeepSeek API
                 (guarda la API key, verifica que seas el propietario)
```

| Pieza | Qué hace | Por qué |
|---|---|---|
| **React + Vite** (`src/`) | Interfaz: resumen, movimientos, análisis, deudas, asesor, ajustes | Vite compila rápido y genera archivos estáticos que Netlify sirve gratis. |
| **Supabase** | Base de datos Postgres, login y seguridad | Gratis, y la seguridad la hacen las **políticas RLS** en la base: solo el email propietario lee/escribe, aunque la clave publicable sea pública. |
| **Funciones SQL** (`resumen()`, `gastos_categoria()`, `revisar_tope()`…) | Cálculos de saldos, topes, deudas | El cálculo vive junto a los datos: una consulta en vez de muchas. |
| **Netlify Function** (`netlify/functions/asesor.mts`) | Único "backend" propio | La API key de DeepSeek es secreta y no puede ir al navegador. |
| **`src/lib/data.js`** | Toda la lectura/escritura de datos | Cuando pasemos a Express + VPS (fase 2), solo cambia este archivo. |

### Privacidad con la IA
Antes de enviar nada, la página **Asesor IA** te muestra el JSON exacto: totales por mes y
categoría, saldos, topes y deudas con nombres reemplazados por "Persona 1, 2…". Nunca se
envían descripciones ni nombres. Solo se envía si marcas la casilla de consentimiento.

## Suposiciones de la v1
- Moneda única: **COP**, sin decimales. Sin tarjetas de crédito ni cuentas en dólares.
- Datos en el proyecto Supabase existente (tablas `cuentas`, `categorias`, `movimientos`, `deudas`, `recurrentes`, `terceros`).
- El **perfil para la IA** (sobre mí, metas) se guarda solo en el navegador (localStorage).
- Un solo usuario (propietario). Multiusuario llega en una fase posterior.

## Configuración

Variables de entorno en Netlify (*Site configuration → Environment variables*):

| Variable | Pública | Valor |
|---|---|---|
| `VITE_SUPABASE_URL` | sí | URL del proyecto Supabase |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | sí | clave `sb_publishable_…` |
| `DEEPSEEK_API_KEY` | **secreta** | tu clave de https://platform.deepseek.com (alcance: Functions) |
| `DEEPSEEK_MODEL` | no | opcional, por defecto `deepseek-chat` |

## Desarrollo local
```bash
cp .env.example .env.local   # pon la URL y la clave publicable
npm install
npm run dev                  # solo frontend
npx netlify dev              # frontend + función del asesor
```

## Publicar en Cloudflare Pages

- Build: `npm run build` · Carpeta de salida: `dist` (Node 22, ver `.node-version`).
- La carpeta `functions/` tiene la función `/api/asesor` para Cloudflare; `netlify/functions/` la de Netlify. Ambas usan `server/asesor.js`.
- Sin `404.html`, Cloudflare Pages sirve `index.html` en cualquier ruta (modo SPA).
- Variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` y, como secreto, `DEEPSEEK_API_KEY` (opcional `DEEPSEEK_MODEL`).

## Plan y presupuesto

- **Presupuesto:** Planificación → Presupuesto define `categorias.tope_mensual`.
- **Mi Plan:** la función SQL `plan_dinero()` calcula, hasta el próximo pago (el 15 o el último día del mes), cuánto pasar a la cuenta de ahorro, cuánto gastar en comidas y cuánto queda libre. La app no mueve dinero.
- **Cálculo:** dinero en cuentas sin la de ahorro − pagos fijos y deudas que vencen antes del pago − parte del presupuesto que corresponde a esos días − reserva mínima. De lo que sobra, `ajustes.ahorro_pct` (50 % por defecto) va al ahorro, contando lo ya transferido en la quincena.
- **Nómina anticipada:** si hay un ingreso con categoría «Nómina» en los 5 días previos al pago, el plan pasa a la quincena siguiente.
- Requiere `supabase/migrations/20261225_plan_dinero.sql`. Pruebas: `supabase/pruebas/escenarios_plan_dinero.sql`.

## Jornada y nómina quincenal

- **Cálculo** (`src/lib/nomina.js`, funciones puras, sin IA ni base de datos): limpia las marcas, asigna el turno programado, cuenta horas adicionales, clasifica cada hora, calcula horas ley y liquida la quincena. Lo usan Jornada, el PDF, la revisión de colilla y Alexa. Es una estimación, no una liquidación oficial.
- **Configuración** (`/jornada/configuracion`): ningún valor de pago está en el código. Salario, divisor, recargos y aportes tienen fecha de vigencia (`nomina_parametros`). Los ingresos y descuentos guardan una versión por cambio (`nomina_concepto_versiones`), que nunca se edita ni se borra: en cada quincena vale la última guardada entre las que ya rigen. `nomina_ajustes` cambia un valor en una sola quincena.
- **Quincenas:** se identifican por los días trabajados: `2026-12-1` es del 1 al 15 y `2026-12-2`, del 16 al último día.
- **Compensatorio:** se marca en cada domingo o festivo. Mientras no se sepa, el pago es un rango de mínimo a máximo.
- **Horas ley:** regla por confirmar con nómina.
- **Colilla:** «Comparar con colilla» muestra la diferencia entre lo pagado y lo estimado; «Revisar colilla» lee el PDF y lo compara con la ley (`src/lib/laboral.js` y `src/lib/colilla.js`).
- Requiere `supabase/migrations/20261231_nomina.sql` antes de publicar la app o la función de Alexa. Pruebas: `npm run test:nomina` y `supabase/pruebas/escenarios_nomina.sql`. El repositorio es público: las pruebas usan datos simulados, y las cifras reales se leen de un archivo privado con `NOMINA_REAL`.

## Predicción de turnos

- **Horario → Predecir Turnos** calcula los días sin horario según el ciclo de tres semanas (de sábado a viernes): descanso → 12 h de día → 12 h de noche. Muestra la estimación y solo se guarda si se confirma; nunca reemplaza días ya guardados.
- **Cálculo** (`src/lib/ciclo.js`, sin IA ni base de datos): `findesConocidos()` reconoce los fines de semana registrados, `tipoFinde()` continúa el ciclo desde el último y `predecir()` devuelve los días que faltan. Las horas habituales se cambian solo si otra se repite.
- Pruebas: `npm run test:ciclo`.

## Despensa, recetas y mercado

- **Despensa** (`/mercado`): productos por sección (nevera, alacena, otros), añadidos con un formulario que sugiere los que ya existen. Se guardan en g, ml o unidad. Cantidad vacía = hay, sin medir; cero = agotado, y el producto se conserva.
- **Lista de Compras:** ingredientes por comprar y para qué comida son. Lo comprado pasa a su sección de la despensa.
- **Recetas:** DeepSeek propone tres, en modo Ahorro o Libre, con lo que hay en casa. Quedan guardadas; qué falta se calcula en la app contra la despensa actual. En Ahorro se puede incluir, si se marca, el presupuesto de comida por día de `plan_dinero()`.
- **Favoritas y receta elegida:** `recetas.favorita` y `recetas.elegida` (máximo una, con `elegir_receta()`). La lista de compras muestra qué falta para las favoritas (`faltanFavoritas()` en `src/lib/mercado.js`).
- **Cocinar:** al elegir una receta, lo que falta pasa a la lista de compras, la receta queda en verde, sus pasos se marcan (`recetas.hechos` y `paso`) y se puede charlar con la IA para reformularla (`recetas.chat`). «Ya la Preparé» la anota en `recetas_preparadas`, y la app avisa si se repite.
- **Tiempo antes del turno:** sale del horario; una receta alcanza si su duración más 45 minutos cabe antes de la entrada (`src/lib/cocina.js`). A DeepSeek solo van los minutos libres, no el horario.
- **Compartido con Alexa:** `src/lib/cocina.js`, `server/recetas.js` (pedir recetas a DeepSeek) y `src/lib/mercado.js` (comparar con la despensa); ninguno usa red ni navegador, salvo la llamada a DeepSeek.
- **Precios:** `server/mercado.js` usa la búsqueda web de DeepSeek (`deepseek_web_search`, que no filtra por ubicación) de a cuatro productos. Se descarta todo precio cuya página no esté entre las fuentes de la búsqueda; eso no garantiza que el precio sea exacto ni que esté vigente en la tienda.
- **Historial:** `consultas_precios` guarda cada consulta, también las que no encuentran nada, y se reutiliza 7 días por producto y ciudad.
- **Permiso:** nada se envía sin marcar la autorización, que se recuerda en el navegador.
- Requiere `supabase/migrations/20261228_despensa.sql`, `20261228_despensa_secciones.sql`, `20261228_recetas_favoritas.sql` y `20261228_cocina.sql`. Pruebas: `npm run test:mercado` y `supabase/pruebas/escenarios_despensa.sql`.

## Alexa (skill privada, solo para el propietario)

`supabase/functions/alexa/` responde por voz el saldo, el saldo por cuenta y un análisis de DeepSeek.

- **Análisis:** si hay uno guardado, pregunta si quiere ese o uno nuevo. Para uno nuevo pregunta el periodo: último mes (30 días), últimos 3 meses o últimos 6. También se puede decir de una vez: «un análisis de los últimos seis meses».
- **Permiso:** cada análisis nuevo pregunta «¿Autoriza este envío?». Solo un «sí» envía datos, y lo enviado queda en `analisis_ia.datos_enviados`.
- **Acceso:** exige la firma de Amazon, una solicitud reciente, el Skill ID y el usuario de Amazon del propietario. Sin los secretos configurados rechaza todo.
- **Preguntas libres:** `PreguntaIntent` recibe la frase completa y `preguntas.js` la entiende por palabras clave (deudas, saldos, ingresos, gastos, metas, topes, fijos, últimos movimientos, horario), sin IA.
- **Preguntas que las reglas no entienden:** solo entonces `ia.js` envía a DeepSeek el texto de la pregunta (sin saldos, movimientos ni listas de nombres) para saber a cuál pregunta conocida se parece. La respuesta vuelve a pasar por las reglas y las cifras salen de la base; no puede registrar, corregir ni borrar. No envía frases con PIN o claves. Alexa dice qué entendió. Se apaga con el secreto `ALEXA_IA_PREGUNTAS = no`.
- **Deudas:** si nombra a la persona («¿cuánto le debo a Juan?») responde directo; con «¿cuánto debo?» o «¿cuánto me deben?» pregunta si quiere el total o una sola persona y dice los nombres. Esos nombres se le pasan a Alexa durante la conversación (`Dialog.UpdateDynamicEntities`) para que los reconozca.
- **Saldo de una cuenta:** «¿cuánta plata tengo en Nequi?», «el saldo de Nu». Llega por `SaldoCuentaIntent`; si no reconoce la cuenta, lo dice y lee todas.
- **Últimos movimientos:** «los últimos tres movimientos», «mis últimos gastos», «los movimientos de ayer». Dice fecha, monto, categoría y cuenta; 5 si no se pide otra cantidad y máximo 10.
- **Análisis guardado:** queda en `analisis_ia`, venga de Alexa o de la app. Alexa lo relee con «mi último análisis» y la app lo muestra en Asesor IA, sin enviar datos otra vez. En tono cercano termina con un regaño sin anunciarlo; el insulto y la forma de empezar se sortean en cada análisis (`regano.js`).
- **Registrar:** «registra un gasto de 20 mil pesos en comidas con Nequi». Pregunta lo que falte y, en los gastos, una descripción opcional después de la categoría; repite el movimiento y solo lo guarda (con fecha de hoy y `origen = 'alexa'`) si se confirma. Sin PIN configurado, cualquiera que use el Echo podría registrar.
- **Ahorro:** «¿cuánto puedo ahorrar?», «¿cuánto puedo gastar en comidas?», «¿cuánto me queda libre?». Lee `plan_dinero()`, igual que la app; solo recomienda. Si esa función no está en la base, lo dice y «libre» usa el cálculo anterior.
- **Conversación:** el nombre de invocación es «ton seis dieciocho» («Echo, abre ton seis dieciocho») y se presenta como Airi. Antes de pegar el modelo en la consola, revisar que conserve el nombre que tenga allí. Tras compilar un nombre nuevo, Alexa puede tardar varios minutos en reconocerlo y mientras tanto abre con el anterior: conviene esperar y volver a probar. Cada compilación, aunque no cambie el nombre, puede dejar la skill sin abrir hasta unos 25 minutos; es mejor agrupar los cambios del modelo. Apagar y encender «Skill testing» debe ser el último recurso, porque Amazon cambia el identificador y hay que actualizar `ALEXA_USER_ID`. Saluda corto; enumera las consultas solo con «no recuerdo» o «ayuda». «¿Cuál es mi horario?» dice el turno de hoy, el de mañana y los días que siguen hasta el domingo, sin repetir (el fin de semana, sigue con la semana que empieza). Los días futuros sin turno guardado se calculan con `src/lib/ciclo.js` y lo avisa; en tono cercano bromea con los fines de semana de 12 horas y los de descanso. «¿Qué días trabajo?» sin decir la semana pregunta cuál. «¿Qué turno me toca el 5 de enero?» dice el día en que cae y el turno. «¿Cuándo es mi próximo descanso?» busca el que sigue si ya está descansando. «No», «ya» o «gracias» cierran.
- **Cocinar y mercar:** `cocina.js`. «¿Qué puedo cocinar hoy?» pregunta el antojo, avisa qué se envía a DeepSeek y propone dos recetas con lo que falta de cada una; si ya hay una guardada con ese nombre, la ofrece primero. Al elegir, la marca como elegida y agrega lo que falta a la lista de compras. Antes de elegir dice qué falta para cada una, si ya la preparó hace poco y si no alcanza el tiempo antes del turno (`src/lib/cocina.js`). «¿Cómo la preparo?» lee un paso a la vez; «siguiente» marca el anterior como hecho, «gracias» o «listo» paran, y «dame el paso 2» o «sigamos con la receta» retoman otro día. «Tengo una duda», «no tengo cebolla» o «hazla para cuatro personas» le preguntan a DeepSeek sobre la receta; pide permiso una vez por conversación, y si la receta cambia se guarda en la misma fila. «Ya la preparé» la anota en el historial. «Voy de compras» lee la lista y lo que falta para las favoritas. «Agrega leche a la lista», «guárdala en favoritas» y «¿qué tengo en la nevera?» también funcionan. No pide PIN. DeepSeek puede tardar más de los 8 segundos que espera Alexa: la receta se pide en segundo plano (`server/recetas.js`) y Alexa pregunta si ya está.
- **Viajar:** `viaje.js`. «Quiero viajar el 31 a mi casa» pregunta lo que falte (ciudad, origen, ida y regreso), avisa si trabaja esos días y pide permiso para buscar los pasajes. A la búsqueda web de DeepSeek solo van la ruta, las fechas y el transporte (`server/viajes.js`); se descartan los precios sin una página que la búsqueda haya encontrado. Si alcanza lo decide `plan_dinero()`, sin IA: sí (hasta la mitad de lo libre), justo o no. Si no lo encuentra, pregunta el precio. «¿Cómo va mi viaje?» lo retoma. Pide PIN. No compra nada.
- **Corregir:** «borra el último gasto», «borra el gasto de 20 mil», «corrige el último gasto a 15 mil». Lee el movimiento completo y solo cambia si se confirma con un sí. Un movimiento a la vez; no toca deudas ni transferencias.
- **Cierre de quincena:** «¿cómo cerró la quincena?», «¿cómo voy en esta quincena?». Lee `cierre_quincena()`, igual que la app.
- **PIN:** se crea en Ajustes → Aplicación. Alexa lo pide una vez por conversación antes de decir cifras o registrar; el horario queda libre. La base guarda solo el hash y bloquea 15 minutos tras 3 intentos fallidos.
- **Trabajo:** «¿qué días me toca trabajar?», «¿cuándo me toca descanso?», «¿cuánto me van a pagar esta quincena?», «¿cuántas horas extras llevo?». El pago usa el mismo cálculo de Jornada (`src/lib/nomina.js` y `src/lib/laboral.js`), así que al desplegar hay que incluir esos archivos.
- **Tono:** usa el que se elige en la app (Ajustes → Perfil IA, `ajustes.tono_ia`): formal o cercano.
- **Tiempo:** Alexa espera unos 8 segundos. Si DeepSeek tarda más, el análisis se guarda y se lee después.

Para activarla:
1. Aplicar `supabase/migrations/20261223_analisis_ia.sql`, `20261224_tono_ia.sql`, `20261224_origen_alexa.sql`, `20261224_horario.sql` `20261225_pin_alexa.sql`, `20261225_guardar_analisis_web.sql` y `20261228_viajes.sql`.
2. Desplegar la función `alexa` con `verify_jwt = false` (Alexa no envía un token de Supabase).
3. Definir los secretos en Supabase: `ALEXA_SKILL_ID`, `ALEXA_USER_ID` y `DEEPSEEK_API_KEY` (opcional `DEEPSEEK_MODEL`, por defecto `deepseek-flash`).
   `ALEXA_USER_ID` aparece en los registros de la función la primera vez que se usa la skill.
4. En la consola de Alexa: pegar `modelo.es.json` en *JSON Editor*, poner la URL `https://<proyecto>.supabase.co/functions/v1/alexa` como *Endpoint* HTTPS
   (certificado: subdominio con certificado comodín), compilar y activar las pruebas en *Development*.

Pruebas: `npm run test:alexa`, `npm run test:viaje`, `npx deno@2.1.4 run -A scripts/probar-alexa-firma.ts` (firma), `supabase/pruebas/escenarios_alexa.sql`, `supabase/pruebas/escenarios_pin_alexa.sql` y `supabase/pruebas/escenarios_analisis_ia.sql`.
