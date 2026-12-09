import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { variableRequerida } from './config/entorno';
import { AdministracionModule } from './administracion/administracion.module';
import { InventarioModule } from './inventario/inventario.module';
import { ClinicaModule } from './clinica/clinica.module';
import { CotizadorModule } from './cotizador/cotizador.module';
import { AuthModule } from './auth/auth.module';
import { ContextoModule } from './contexto/contexto.module';
import { PacientesModule } from './pacientes/pacientes.module';
import { SaludModule } from './salud/salud.module';
import { VentasModule } from './ventas/ventas.module';
import { CajaModule } from './caja/caja.module';
import { ReportesModule } from './reportes/reportes.module';
import { WebModule } from './web/web.module';

/**
 * Módulo raíz.
 * La API se conecta con el rol de aplicación (DB_APP_USER), que NO es dueño
 * de las tablas: así PostgreSQL le aplica Row Level Security.
 * El esquema se cambia solo con migraciones (synchronize desactivado).
 */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: '.env' }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const leer = (n: string) => config.get<string>(n);
        return {
          type: 'postgres' as const,
          host: variableRequerida('DB_HOST', leer),
          port: Number(variableRequerida('DB_PORT', leer)),
          database: variableRequerida('DB_NAME', leer),
          username: variableRequerida('DB_APP_USER', leer),
          password: variableRequerida('DB_APP_PASSWORD', leer),
          autoLoadEntities: true,
          synchronize: false,
          migrationsRun: false,
        };
      },
    }),
    ContextoModule,
    AuthModule,
    SaludModule,
    PacientesModule,
    AdministracionModule,
    InventarioModule,
    ClinicaModule,
    CotizadorModule,
    VentasModule,
    CajaModule,
    ReportesModule,
    WebModule,
  ],
})
export class AppModule {}
