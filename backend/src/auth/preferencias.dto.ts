import { IsBoolean, IsIn, IsOptional } from 'class-validator';
import { TEMAS, Tema } from './auth.service';

/** Cuerpo de PATCH /api/sesion/preferencias. Ambos campos son opcionales. */
export class PreferenciasDto {
  @IsIn(TEMAS, { message: 'El tema debe ser "claro" u "oscuro"' })
  @IsOptional()
  tema?: Tema;

  @IsBoolean({ message: 'menuReducido debe ser verdadero o falso' })
  @IsOptional()
  menuReducido?: boolean;
}
