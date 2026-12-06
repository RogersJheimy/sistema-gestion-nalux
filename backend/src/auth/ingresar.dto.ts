import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

/**
 * Cuerpo de POST /api/auth/ingresar.
 * Los decoradores de validación se evalúan de ABAJO hacia arriba y, con stopAtFirstError,
 * se informa solo el primer error: por eso IsString va al final.
 */
export class IngresarDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MaxLength(200, { message: 'El correo o usuario es demasiado largo' })
  @IsNotEmpty({ message: 'Ingresa tu correo o usuario' })
  @IsString({ message: 'Ingresa tu correo o usuario' })
  identificador: string;

  @MaxLength(200, { message: 'La contraseña es demasiado larga' })
  @IsNotEmpty({ message: 'Ingresa tu contraseña' })
  @IsString({ message: 'Ingresa tu contraseña' })
  contrasena: string;
}
