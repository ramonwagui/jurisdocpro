import 'fastify';
import type { Cargo } from '../utils/auth';

interface JwtPayload {
  id: string;
  email: string;
  cargo: Cargo;
  iat: number;
  exp: number;
}

declare module 'fastify' {
  interface FastifyInstance {
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }

  interface FastifyRequest {
    user: JwtPayload;
  }
}
