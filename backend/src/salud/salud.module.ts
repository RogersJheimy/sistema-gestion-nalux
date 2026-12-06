import { Controller, Get, Module } from '@nestjs/common';
import { DataSource } from 'typeorm';

@Controller('salud')
export class SaludController {
  constructor(private readonly dataSource: DataSource) {}

  /** GET /api/salud — comprueba que la API y la base de datos responden. */
  @Get()
  async estado() {
    let baseDatos: 'ok' | 'sin conexión' = 'ok';
    try {
      await this.dataSource.query('SELECT 1');
    } catch {
      baseDatos = 'sin conexión';
    }
    return {
      estado: 'ok',
      servicio: 'api-nalux',
      baseDatos,
      fecha: new Date().toISOString(),
    };
  }
}

@Module({ controllers: [SaludController] })
export class SaludModule {}
