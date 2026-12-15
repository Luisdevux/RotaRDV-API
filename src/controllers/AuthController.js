// src/controllers/AuthController.js

import jwt from 'jsonwebtoken';
import { promisify } from 'util';
import {
    CommonResponse,
    CustomError,
    HttpStatusCodes,
    messages
} from '../utils/helpers/index.js';
import { LoginSchema } from '../utils/validators/schemas/zod/LoginSchema.js';
import { GoogleLoginSchema } from '../utils/validators/schemas/zod/GoogleLoginSchema.js';
import { UsuarioIdSchema } from '../utils/validators/schemas/zod/querys/UsuarioQuerySchema.js';
import AuthService from '../services/AuthService.js';
import {
    templateErroVerificacao,
    templateSucessoVerificacao
} from '../utils/templates/paginaVerificacao.js';

class AuthController {
    constructor() {
        this.service = new AuthService();
    }

    login = async (req, res) => {
        const body = req.body || {};
        const validatedBody = LoginSchema.parse(body);
        const data = await this.service.login(validatedBody);
        return CommonResponse.success(res, data);
    }

    googleLogin = async (req, res) => {
        const { idToken } = GoogleLoginSchema.parse(req.body || {});
        const data = await this.service.loginComGoogle(idToken);
        return CommonResponse.success(res, data);
    }

    logout = async (req, res) => {
        const token = req.body.access_token || req.headers.authorization?.split(' ')[1];

        if (!token || token === 'null' || token === 'undefined') {
            throw new CustomError({
                statusCode: HttpStatusCodes.BAD_REQUEST.code,
                errorType: 'invalidLogout',
                field: 'Logout',
                details: [],
                customMessage: 'Token de acesso é obrigatório para logout.'
            });
        }

        let decoded;
        try {
            decoded = await promisify(jwt.verify)(
                token,
                process.env.JWT_SECRET_ACCESS_TOKEN,
                { algorithms: ['HS256'] }
            );
        } catch (err) {
            if (err.name === 'TokenExpiredError') {
                // Token expirado: verifica assinatura HS256 ignorando apenas expiração para revogar a sessão com segurança
                decoded = await promisify(jwt.verify)(
                    token,
                    process.env.JWT_SECRET_ACCESS_TOKEN,
                    { algorithms: ['HS256'], ignoreExpiration: true }
                );
            } else {
                throw new CustomError({
                    statusCode: HttpStatusCodes.INVALID_TOKEN.code,
                    errorType: 'notAuthorized',
                    field: 'Token',
                    details: [],
                    customMessage: 'Token inválido.'
                });
            }
        }

        if (!decoded || !decoded.id) {
            throw new CustomError({
                statusCode: HttpStatusCodes.INVALID_TOKEN.code,
                errorType: 'notAuthorized',
                field: 'NotAuthorized',
                details: [],
                customMessage: 'Token inválido.'
            });
        }

        const decodedId = UsuarioIdSchema.parse(decoded.id);
        await this.service.logout(decodedId);

        return CommonResponse.success(res, null, HttpStatusCodes.OK.code, messages.success.logout);
    }

    refresh = async (req, res) => {
        const token = req.body.refresh_token;

        if (!token || token === 'null' || token === 'undefined') {
            throw new CustomError({
                statusCode: HttpStatusCodes.BAD_REQUEST.code,
                errorType: 'invalidRefresh',
                field: 'Refresh',
                details: [],
                customMessage: 'Refresh token é obrigatório.'
            });
        }

        let decoded;
        try {
            decoded = await promisify(jwt.verify)(
                token,
                process.env.JWT_SECRET_REFRESH_TOKEN,
                { algorithms: ['HS256'] }
            );
        } catch (err) {
            if (err.name === 'TokenExpiredError') {
                throw new CustomError({
                    statusCode: HttpStatusCodes.UNAUTHORIZED.code,
                    errorType: 'tokenExpired',
                    field: 'Token',
                    details: [],
                    customMessage: 'Refresh token expirado. Faça login novamente.'
                });
            }
            throw new CustomError({
                statusCode: HttpStatusCodes.UNAUTHORIZED.code,
                errorType: 'invalidToken',
                field: 'Token',
                details: [],
                customMessage: 'Refresh token inválido.'
            });
        }

        const data = await this.service.refresh(decoded.id, token);
        return CommonResponse.success(res, data);
    }

    recuperaSenha = async (req, res) => {
        const body = req.body || {};
        const email = body.email ? body.email.trim().toLowerCase() : null;
        const origem = body.origem || req.query.origem || req.headers['x-client-origin'] || 'web';

        if (!email || typeof email !== 'string' || !email.includes('@')) {
            throw new CustomError({
                statusCode: HttpStatusCodes.BAD_REQUEST.code,
                errorType: 'validation',
                field: 'email',
                details: [],
                customMessage: 'Email válido é obrigatório para recuperação de senha.'
            });
        }

        const data = await this.service.recuperaSenha({ email, origem });
        return CommonResponse.success(res, data);
    }

    atualizarSenhaToken = async (req, res) => {
        const tokenRecuperacao = req.query.token || req.params.token || null;
        const senha = req.body.senha || null;

        if (!tokenRecuperacao) {
            throw new CustomError({
                statusCode: HttpStatusCodes.UNAUTHORIZED.code,
                errorType: 'validation',
                field: 'token',
                details: [],
                customMessage: 'Token de recuperação é obrigatório.'
            });
        }

        if (!senha) {
            throw new CustomError({
                statusCode: HttpStatusCodes.BAD_REQUEST.code,
                errorType: 'validation',
                field: 'senha',
                details: [],
                customMessage: 'Nova senha é obrigatória.'
            });
        }

        const senhaForteRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[\W_]).{8,}$/;
        if (!senhaForteRegex.test(String(senha))) {
            throw new CustomError({
                statusCode: HttpStatusCodes.BAD_REQUEST.code,
                errorType: 'validation',
                field: 'senha',
                details: [{
                    path: 'senha',
                    message: 'A senha deve conter pelo menos 8 caracteres, 1 letra maiúscula, 1 minúscula, 1 número e 1 caractere especial.'
                }],
                customMessage: 'A senha deve conter pelo menos 8 caracteres, 1 letra maiúscula, 1 minúscula, 1 número e 1 caractere especial.'
            });
        }

        const data = await this.service.atualizarSenhaToken(tokenRecuperacao, senha);
        return CommonResponse.success(res, data, HttpStatusCodes.OK.code, 'Senha atualizada com sucesso.');
    }

    alterarSenhaAutenticado = async (req, res) => {
        const { senha_atual, nova_senha } = req.body || {};
        if (!senha_atual || !nova_senha) {
            throw new CustomError({
                statusCode: HttpStatusCodes.BAD_REQUEST.code,
                errorType: 'validation',
                field: 'senha',
                details: [],
                customMessage: 'Informe a senha atual e a nova senha.'
            });
        }
        const senhaForteRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[\W_]).{8,}$/;
        if (!senhaForteRegex.test(String(nova_senha))) {
            throw new CustomError({
                statusCode: HttpStatusCodes.BAD_REQUEST.code,
                errorType: 'validation',
                field: 'nova_senha',
                details: [{
                    path: 'nova_senha',
                    message: 'A nova senha deve conter pelo menos 8 caracteres, 1 letra maiúscula, 1 minúscula, 1 número e 1 caractere especial.'
                }],
                customMessage: 'A nova senha deve conter pelo menos 8 caracteres, 1 letra maiúscula, 1 minúscula, 1 número e 1 caractere especial.'
            });
        }
        const data = await this.service.alterarSenhaAutenticado(req.user_id, senha_atual, nova_senha);
        return CommonResponse.success(res, data, HttpStatusCodes.OK.code, 'Senha alterada com sucesso.');
    }

    signup = async (req, res) => {
        const data = await this.service.signupEmpresa(req.body);
        return CommonResponse.created(res, data, 'Empresa e Administrador cadastrados com sucesso.');
    }

    /**
     * Verificar email do usuário
     */
    verificarEmail = async (req, res) => {
      const { token } = req.query;
      const appSchemeUrl = process.env.APP_SCHEME_URL || 'rotardv://auth/verified';

      if (!token) {
        return res.status(HttpStatusCodes.BAD_REQUEST.code).send(templateErroVerificacao('Token de verificação não fornecido.', appSchemeUrl));
      }

      try {
        await this.service.verificarEmail(token);
        return res.status(HttpStatusCodes.OK.code).send(templateSucessoVerificacao(appSchemeUrl));
      } catch (error) {
        // Obter uma mensagem de erro mais amigável ou usar a do serviço
        const detalhe = error.customMessage || error.message || 'Falha ao processar o token. Ele pode ser inválido ou expirado.';
        return res.status(HttpStatusCodes.BAD_REQUEST.code).send(templateErroVerificacao(detalhe, appSchemeUrl));
      }
    };
}

export default AuthController;
