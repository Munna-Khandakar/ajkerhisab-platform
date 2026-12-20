import { Module } from '@nestjs/common';
import { WorkspacesModule } from '../workspaces/workspaces.module.js';
import { UsersController } from './users.controller.js';
import { SessionsService } from './sessions.service.js';
import { UsersService } from './users.service.js';

@Module({
  imports: [WorkspacesModule],
  controllers: [UsersController],
  providers: [UsersService, SessionsService],
})
export class UsersModule {}
