import { FastifyRequest, FastifyReply } from 'fastify';
import { Cargo, getUser } from '../utils/auth';
import { hasAnyRole, sendForbidden } from '../utils/authorization';

export function authorize(...allowedRoles: Cargo[]) {
  return async function authorizeRole(request: FastifyRequest, reply: FastifyReply) {
    const user = getUser(request);

    if (!hasAnyRole(user.cargo, allowedRoles)) {
      return sendForbidden(reply);
    }
  };
}
