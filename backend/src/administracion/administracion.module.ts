import { Module } from '@nestjs/common';
import {
  AuditoriaController,
  OrganizacionController,
  PermisosController,
  PlantillasController,
  SucursalesController,
  UsuariosController,
} from './administracion.controller';
import { AuditoriaService } from './auditoria.service';
import { OrganizacionService } from './organizacion.service';
import { PermisosService } from './permisos.service';
import { PlantillasService } from './plantillas.service';
import { SucursalesService } from './sucursales.service';
import { UsuariosService } from './usuarios.service';

/** Administración (H4): usuarios, permisos, plantillas, sucursales y campañas, configuración de la óptica y auditoría. */
@Module({
  controllers: [PermisosController, UsuariosController, PlantillasController, SucursalesController, OrganizacionController, AuditoriaController],
  providers: [PermisosService, UsuariosService, PlantillasService, SucursalesService, OrganizacionService, AuditoriaService],
})
export class AdministracionModule {}
