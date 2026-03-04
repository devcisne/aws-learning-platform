import { Controller, Get } from '@nestjs/common';
import { AppService } from './app.service';
import { hello } from '@aws-learning-platform/utils';
import { HttpStatus } from '@aws-learning-platform/types';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) { }

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }
}
