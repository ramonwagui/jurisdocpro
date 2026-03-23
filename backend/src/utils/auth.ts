import { FastifyRequest } from 'fastify';

export const CARGOS = ['ADVOGADO', 'SECRETARIO', 'SUPERVISOR', 'ADMIN'] as const;
export type Cargo = (typeof CARGOS)[number];

export interface JwtPayload {
  id: string;
  email: string;
  cargo: Cargo;
  iat: number;
  exp: number;
}

export function getUser(request: FastifyRequest): JwtPayload {
  return request.user as JwtPayload;
}
