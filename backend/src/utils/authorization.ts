import { FastifyReply } from 'fastify';
import { Cargo, JwtPayload } from './auth';

export function hasAnyRole(userRole: Cargo, allowedRoles: Cargo[]) {
  return allowedRoles.includes(userRole);
}

export function canManageProcess(
  user: JwtPayload,
  process: { createdBy: string | null; assignedTo: string | null }
) {
  if (user.cargo === 'ADMIN' || user.cargo === 'SUPERVISOR') {
    return true;
  }

  return process.createdBy === user.id || process.assignedTo === user.id;
}

export function sendForbidden(reply: FastifyReply, message = 'Você não tem permissão para esta ação') {
  return reply.status(403).send({
    error: 'FORBIDDEN',
    message,
  });
}
