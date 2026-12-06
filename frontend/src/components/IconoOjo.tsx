type Props = { tamano?: number; color?: string };

/** Icono genérico de ojo (trazo), usado en tarjetas de módulos y servicios. */
export function IconoOjo({ tamano = 20, color = "var(--dorado)" }: Props) {
  return (
    <svg
      width={tamano}
      height={tamano}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}
