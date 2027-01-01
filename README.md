# Armwrestling Sim v2.2

Simulador web de pulsos profesionales (Armwrestling) para PC en español.

- **Web en directo:** https://viksua71-albus.github.io/armwrestling-sim/
- **Formatos:** Doble eliminación oficial (WAF) con Bracket Reset, Liga + Playoffs Top 4, Eliminación directa con 3.º puesto y **Campeonato a dos brazos (Absoluto: Derecho + Izquierdo)**.
- **Brazo:** Derecho, Izquierdo y Absoluto (ambos brazos).
- **Motor biomecánico v2.0:** Antropometría automática, posición de cuerpo y pierna (`🦵 Posición`), desgaste acumulado en la noche del torneo con chequeo médico pre-cruce (Walkover `WO`), lectura y contra del rival en Supermatch (`👁️ TÉCNICA LEÍDA`), resbalón involuntario por sudor (`💧 Sudor`) integrado con la correa oficial, contención de dedos, riser, sticky point, faltas WAF y parte médico con bajas permanentes en tiempo real.

## Corrección v2.0.1

- Carga masiva tolerante: detecta cada campo por su contenido, descarta el índice inicial y acepta coma, punto y coma, tabulador, · y |, con decimales españoles y avisos para datos opcionales ausentes.

## Cambio v2.0.2

- Cartel «Arm Wrestling Tournament · Alba.com» a todo el ancho, visible en todas las pestañas, con fondo neón difuminado.

## Corrección v2.0.3

- El cinturón y el título pertenecen siempre al ganador del torneo. La superpelea contra 🔒 Alba es una exhibición: cuenta para historial, récord, H2H y ELO, pero no da ni quita cinturón, títulos ni defensas. Los datos anteriores se corrigen al cargar o importar.

## Novedades v2.2

- **🏋️ Campamento y evolución de carrera:** entre torneos cada luchador trabaja su punto débil (muñeca, dedos, presión lateral, presión atrás o tendones). Las ganancias quedan guardadas en IndexedDB y se ven en la ficha y en el registro de Carrera. La curva de edad mantiene la meseta entre los 30 y los 40 años, los tendones se adaptan con los años de carrera y un parón largo deja óxido.
- **✊ Mano libre en el agarrador:** cada luchador aporta empuje de cuerpo desde el agarrador. Soltarlo es falta WAF, con una frecuencia baja. La fatiga de esa mano reduce su aporte en los combates largos.
- **⚡ Reacción a la salida «Ready… Go!»:** cada luchador tiene un tiempo de reacción. Quien sale mejor se queda con la posición inicial de muñeca y dedos. Las salidas en falso dependen de la anticipación y los nervios.
- **⏳ Descanso entre rondas:** en Bo3, Bo5 y supermatch hay descanso entre rondas. El pump y la congestión del antebrazo bajan rápido; el tendón, el ligamento y el codo recuperan despacio y se acumulan. El cronómetro y la recuperación se ven en la mesa.
- **🧠 Estrategia de ritmo:** elección automática según el perfil entre ir a todo al inicio o dosificar para las rondas finales. Los explosivos tienden a ganar las primeras rondas y los de fondo remontan al final.

## Calibración v2.1.1

- La posición de rotura de brazo es menos frecuente y, tras el aviso del árbitro, lo habitual es que el luchador realine el hombro. Fracturas espirales de húmero en torno a 0,3–0,5 % por Bo5 normal y como máximo alrededor de 1–1,5 % con mucha fatiga y carga crónica de codo alta; las paradas arbitrales de seguridad son raras.
- Los tres vectores de fuerza se contrarrestan entre sí: con los mismos atributos, un perfil de presión lateral y uno de presión atrás más subida son competitivos.
- El luchador corrige el apoyo del codo dentro del pad; solo un deslizamiento ocasional lo lleva hasta el borde, por lo que hay menos faltas de codo fuera.

## Novedades v2.1

- **🧭 Fuerza en 3D:** Presión lateral (*Side Pressure*), presión hacia atrás (*Back Pressure*) y subida (*Rise*) calculadas por separado con pesos distintos según técnica/maniobra (Hook, Toproll, Press, King's Move, Posting Toproll…). Ganar un vector puede compensar perder otro (por ejemplo, dominar presión atrás y subida vence a un especialista puro de presión lateral). Visible en el HUD en directo y en el parte médico.
- **🦴 Posición de rotura de brazo:** Cuando el luchador que va perdiendo desalinea el hombro lejos de la mano y deja el codo por detrás bajo torsión (ligado a `🦵 Posición` y fatiga), el árbitro avisa con «¡Cuidado brazo!» y puede detener el combate (parada de seguridad). Si llega la fractura espiral de húmero (rara pero real), se registra en el parte médico con baja de larga duración (4–6 meses) integrada en las bajas médicas en tiempo real.
- **📍 Desplazamiento del codo en el pad:** Desplazar el codo dentro de la almohadilla acorta la palanca propia o alarga la del rival cambiando el par efectivo; pasarse del borde provoca pérdida de apoyo y falta WAF de codo fuera del pad.
- **⚖️ Pesaje y corte de peso:** Cada competidor tiene un peso en báscula frente al límite de su categoría WAF (auto-generado con valores razonables a partir del peso para mantener la carga masiva sin columnas extra, y editable opcionalmente). Los cortes de peso grandes penalizan agarre y resistencia y aumentan calambres y tensión de tendón (`⚡ Tendón`). Persistido en IndexedDB y JSON.
- **🦾 Carga crónica de codo:** El desgaste tendinoso se acumula entre torneos y combates en la ficha y tabla de carrera, se actualiza en tiempo real bajando con los días de descanso y eleva el riesgo de epicondilitis/epitrocleitis y lesiones en futuros pulsos. Los perfiles previos migran a `0` y sobrevive al export/import JSON.
