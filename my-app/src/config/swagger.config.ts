import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ConstantMessageService } from '../utils/ConstantMessage.service.js';

export const SWAGGER_PATH = 'docs';

export const setupSwagger = (app: INestApplication): void => {
  const config = new DocumentBuilder()
    .setTitle(ConstantMessageService.messages.swagger.title)
    .setDescription(ConstantMessageService.messages.swagger.description)
    .setVersion('1.0')
    .addBearerAuth()
    .build();

  const documentFactory = () => {
    const document = SwaggerModule.createDocument(app, config);
    // setup() serves the document outside Nest's router, so it isn't listed on its own
    document.paths[`/${SWAGGER_PATH}-json`] = {
      get: {
        tags: [ConstantMessageService.messages.swagger.docsTag],
        summary: ConstantMessageService.messages.swagger.docsSummary,
        responses: {
          '200': {
            description: ConstantMessageService.messages.swagger.docsResponse,
          },
        },
      },
    };
    return document;
  };

  // UI at /docs, JSON at /docs-json
  SwaggerModule.setup(SWAGGER_PATH, app, documentFactory);
};
