import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { variableRequerida } from '../config/entorno';
import { ContextoOrganizacionInterceptor } from '../contexto/contexto-organizacion.interceptor';
import { AuthController, SesionController } from './auth.controller';
import { AuthService } from './auth.service';
import { PermisosGuard } from './permisos.guard';
import { DURACION_SESION_SEGUNDOS } from './sesion';
import { SesionGuard } from './sesion.guard';
import { SucursalGuard } from './sucursal.guard';

@Module({
  imports: [
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const secreto = variableRequerida('JWT_SECRETO', (n) => config.get<string>(n));
        if (secreto.length < 32) throw new Error('JWT_SECRETO debe tener al menos 32 caracteres.');
        return { secret: secreto, signOptions: { expiresIn: DURACION_SESION_SEGUNDOS, algorithm: 'HS256' }, verifyOptions: { algorithms: ['HS256'] } };
      },
    }),
  ],
  controllers: [AuthController, SesionController],
  providers: [
    AuthService,
    // El orden importa: primero la sesión, luego los permisos y al final la sucursal activa.
    { provide: APP_GUARD, useClass: SesionGuard },
    { provide: APP_GUARD, useClass: PermisosGuard },
    { provide: APP_GUARD, useClass: SucursalGuard },
    { provide: APP_INTERCEPTOR, useClass: ContextoOrganizacionInterceptor },
  ],
})
export class AuthModule {}
