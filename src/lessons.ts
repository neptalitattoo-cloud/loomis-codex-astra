export const steps = [
  {
    title: 'Esfera craneal',
    instruction:
      'Traza un círculo que envuelva el volumen del cráneo. Deja fuera la mandíbula y el mentón.',
    tip: 'Imagina la cabeza sin el pelo. El volumen del peinado puede engañarte al medir el cráneo.',
  },
  {
    title: 'Ejes del rostro',
    instruction:
      'Curva el eje central desde la frente hasta el mentón. Crúzalo con la línea de las cejas para fijar el giro y la inclinación.',
    tip: 'Mira cuánto espacio queda a cada lado del eje. El lado que se aleja se ve más estrecho.',
  },
  {
    title: 'Plano lateral',
    instruction:
      'Recorta el costado de la esfera con una elipse. Traza una cruz en su interior para orientar la sien y ubicar la oreja.',
    tip: 'La elipse se ensancha al girar hacia el perfil. De frente apenas asoma junto a la sien.',
  },
  {
    title: 'Mandíbula',
    instruction:
      'Marca la base del mentón. Desde la zona de la oreja, baja hasta el ángulo de la mandíbula y une ambos puntos con trazos rectos.',
    tip: 'Compara el ancho del mentón con el de la boca antes de redondear las esquinas.',
  },
  {
    title: 'Tercios faciales',
    instruction:
      'Divide el rostro en tres tramos, del nacimiento del pelo a las cejas, de las cejas a la base de la nariz y de ahí al mentón.',
    tip: 'Usa los tercios como referencia. Respeta las diferencias de la foto y el acortamiento por perspectiva.',
  },
  {
    title: 'Rasgos faciales',
    instruction:
      'Sitúa los lagrimales y las comisuras. Dibuja después los párpados, las aletas de la nariz y la unión de los labios.',
    tip: 'Observa los espacios entre rasgos. Una pequeña asimetría suele ser clave para el parecido.',
  },
  {
    title: 'Silueta y masas',
    instruction:
      'Entrecierra los ojos y agrupa el pelo, la cara y el cuello en formas amplias. Dibuja primero el contorno exterior.',
    tip: 'Comprueba la silueta en espejo. Los huecos junto al cuello ayudan a corregir la inclinación.',
  },
  {
    title: 'Línea limpia',
    instruction:
      'Repasa los bordes que definen el parecido. Reduce las líneas de construcción y deja abiertos los contornos que reciben más luz.',
    tip: 'Varía la presión del lápiz. Un trazo fino en el lado iluminado da más volumen que un borde uniforme.',
  },
  {
    title: 'Luz y sombra',
    instruction:
      'Separa luz y sombra en cinco valores. Empieza por el tono medio y profundiza las cuencas de los ojos, la nariz y el cuello.',
    tip: 'Reserva el blanco del papel para los brillos. Las sombras proyectadas suelen tener bordes más nítidos.',
  },
  {
    title: 'Acabado a lápiz',
    instruction:
      'Modela el volumen con trazos que sigan la forma. Suaviza las transiciones de la piel y recupera los detalles de ojos, labios y pelo.',
    tip: 'Aléjate del dibujo antes del último toque. Deja los contrastes más intensos cerca de la mirada.',
  },
]
export const studyKeys = ['masses', 'line', 'values', 'final'] as const
export const guideCount = steps.length - studyKeys.length
