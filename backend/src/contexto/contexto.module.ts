import { Global, Module } from '@nestjs/common';
import { BaseDatosService } from './base-datos.service';
import { VerificarRolBaseDatos } from './verificar-rol';

@Global()
@Module({ providers: [BaseDatosService, VerificarRolBaseDatos], exports: [BaseDatosService] })
export class ContextoModule {}
