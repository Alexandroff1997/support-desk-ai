import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiProduces } from '@nestjs/swagger';
import { AppService } from './app.service';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  @ApiProduces('text/html')
  @ApiOkResponse({ description: 'Greeting', schema: { type: 'string' } })
  getHello(): string {
    return this.appService.getHello();
  }
}
