import { Rol } from '../../users/entities/role.entity';
import { Usuario } from '../../users/entities/user.entity';
import { UsuarioRol } from '../../users/entities/user-role.entity';
import { Perfil } from '../../users/entities/profile.entity';
import { VerificacionIdentidad } from '../../users/entities/identity-verification.entity';
import { TokenRecuperacion } from '../../users/entities/recovery-token.entity';

import { Categoria } from '../../spaces/entities/category.entity';
import { TipoEspacio } from '../../spaces/entities/space-type.entity';
import { Amenidad } from '../../spaces/entities/amenity.entity';
import { Espacio } from '../../spaces/entities/space.entity';
import { EspacioAmenidad } from '../../spaces/entities/space-amenity.entity';
import { Publicacion } from '../../spaces/entities/publication.entity';
import { Fotografia } from '../../spaces/entities/space-image.entity';
import { DisponibilidadHabitual } from '../../spaces/entities/habitual-availability.entity';
import { BloqueoExcepcional } from '../../spaces/entities/exceptional-block.entity';

import { SolicitudArriendo } from '../../bookings/entities/booking.entity';
import { Retencion } from '../../bookings/entities/hold.entity';
import { Pago } from '../../transactions/entities/transaction.entity';
import { Reserva } from '../../bookings/entities/reservation.entity';
import { Comprobante } from '../../transactions/entities/receipt.entity';
import { Valoracion } from '../../bookings/entities/review.entity';

import { AuditoriaAccion } from '../../audit/entities/audit-action.entity';

import { SupportTicket } from '../../support/support-ticket.entity';

export const ALL_ENTITIES = [
  Rol,
  Usuario,
  UsuarioRol,
  Perfil,
  VerificacionIdentidad,
  TokenRecuperacion,
  Categoria,
  TipoEspacio,
  Amenidad,
  Espacio,
  EspacioAmenidad,
  Publicacion,
  Fotografia,
  DisponibilidadHabitual,
  BloqueoExcepcional,
  SolicitudArriendo,
  Retencion,
  Pago,
  Reserva,
  Comprobante,
  Valoracion,
  AuditoriaAccion,
  SupportTicket,
];

export {
  Rol,
  Usuario,
  UsuarioRol,
  Perfil,
  VerificacionIdentidad,
  TokenRecuperacion,
  Categoria,
  TipoEspacio,
  Amenidad,
  Espacio,
  EspacioAmenidad,
  Publicacion,
  Fotografia,
  DisponibilidadHabitual,
  BloqueoExcepcional,
  SolicitudArriendo,
  Retencion,
  Pago,
  Reserva,
  Comprobante,
  Valoracion,
  AuditoriaAccion,
  SupportTicket,
};
