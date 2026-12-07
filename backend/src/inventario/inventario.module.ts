import { Module } from '@nestjs/common';
import { CargaService } from './carga.service';
import { CatalogosService } from './catalogos.service';
import { InventarioController } from './inventario.controller';
import { MovimientosService } from './movimientos.service';
import { ProductosService } from './productos.service';

/** Inventario (H5): productos con variantes, stock por sucursal vía movimientos, catálogos y carga masiva. */
@Module({
  controllers: [InventarioController],
  providers: [ProductosService, MovimientosService, CatalogosService, CargaService],
})
export class InventarioModule {}
