export interface StaffDepartment {
  id: string;
  name: string;
  shortName: string;
  description: string;
  roles: string[];
}

export const STAFF_DEPARTMENTS: StaffDepartment[] = [
  {
    id: 'cuerpo-tecnico',
    name: 'Cuerpo Técnico y Dirección Deportiva',
    shortName: 'Cuerpo Técnico',
    description: 'Dirección táctica, estrategia de partidos, preparación física, arqueros y cantera.',
    roles: [
      'Director Técnico (DT) / Entrenador Principal',
      'Ayudante de Campo / Segundo Entrenador',
      'Preparador Físico (PF)',
      'Entrenador de Arqueros',
      'Analista de Video / Analista Táctico',
      'Director Deportivo / Manager',
      'Coordinador de Divisiones Inferiores / Cantera',
    ],
  },
  {
    id: 'cuerpo-medico',
    name: 'Departamento Médico y Rendimiento (Cuerpo Médico)',
    shortName: 'Cuerpo Médico',
    description: 'Diagnóstico, traumatología, kinesiología, nutrición, psicología y recuperación física.',
    roles: [
      'Médico Deportólogo / Traumatólogo',
      'Kinesiólogo / Fisioterapeuta',
      'Nutricionista Deportivo',
      'Psicólogo Deportivo',
      'Masajista / Masoterapeuta',
    ],
  },
  {
    id: 'logistica',
    name: 'Logística y Soporte Operativo',
    shortName: 'Logística & Campo',
    description: 'Utilería, indumentaria, nexo con autoridades de partido, traslados y mantenimiento de canchas.',
    roles: [
      'Utilero / Encargado de Material',
      'Delegado de Campo / de Equipo',
      'Chofer de Plantel',
      'Personal de Mantenimiento de Césped (Greenkeeper)',
    ],
  },
  {
    id: 'scouting',
    name: 'Captación y Gestión de Talentos (Scouting)',
    shortName: 'Scouting & Datos',
    description: 'Detección en territorio, análisis de métricas y Big Data, y representación legal.',
    roles: [
      'Ojeador / Scout / Visor',
      'Data Scout / Analista de Datos',
      'Agente de Jugadores / Intermediario',
    ],
  },
  {
    id: 'administracion',
    name: 'Área Administrativa, Comercial y Comunicación',
    shortName: 'Admin & Comunicación',
    description: 'Redes sociales, diseño gráfico, prensa, marketing, patrocinios y asesoría legal deportiva.',
    roles: [
      'Community Manager / Diseñador Gráfico',
      'Jefe de Prensa y Comunicación',
      'Gerente de Marketing / Comercial',
      'Abogado Deportivo',
    ],
  },
];

export const ALL_STAFF_ROLES: string[] = STAFF_DEPARTMENTS.flatMap((d) => d.roles);

export const POSICIONES_FUTBOL = [
  'Arquero',
  'Marcador Central',
  'Lateral Derecho',
  'Lateral Izquierdo',
  'Volante Defensivo',
  'Volante Mixto',
  'Enganche / Mediapunta',
  'Extremo Derecho',
  'Extremo Izquierdo',
  'Delantero Centro',
  'Segundo Delantero',
];
