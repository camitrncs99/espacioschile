import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SpacesService } from './spaces.service';
import { SpacesController } from './spaces.controller';
import { Espacio } from './entities/space.entity';
import { Publicacion } from './entities/publication.entity';
import { Fotografia } from './entities/space-image.entity';
import { EspacioAmenidad } from './entities/space-amenity.entity';
import { Amenidad } from './entities/amenity.entity';
import { TipoEspacio } from './entities/space-type.entity';
import { Categoria } from './entities/category.entity';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Espacio,
      Publicacion,
      Fotografia,
      EspacioAmenidad,
      Amenidad,
      TipoEspacio,
      Categoria,
    ]),
    AuthModule,
  ],
  controllers: [SpacesController],
  providers: [SpacesService],
  exports: [SpacesService],
})
export class SpacesModule {}
