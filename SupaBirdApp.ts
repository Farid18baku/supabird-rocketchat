import { IAppAccessors, IConfigurationExtend, IHttp, ILogger, IModify, IPersistence, IRead } from '@rocket.chat/apps-engine/definition/accessors';
import { App } from '@rocket.chat/apps-engine/definition/App';
import { IAppInfo, RocketChatAssociationModel, RocketChatAssociationRecord } from '@rocket.chat/apps-engine/definition/metadata';
import { ISlashCommand, SlashCommandContext } from '@rocket.chat/apps-engine/definition/slashcommands';
import { SettingType } from '@rocket.chat/apps-engine/definition/settings';
import { Env, run, UserConfig } from './src/handler';

declare function setTimeout(cb: () => void, ms: number): unknown;

class SupaBirdCommand implements ISlashCommand {
    public command = 'supabird';
    public i18nParamsExample = 'schedule | scheduled | unschedule | ideas | help';
    public i18nDescription = 'Schedule social media posts and get ideas with SupaBird';
    public providesPreview = false;

    public async executor(context: SlashCommandContext, read: IRead, modify: IModify, http: IHttp, persis: IPersistence): Promise<void> {
        const user = context.getSender();
        const assoc = [
            new RocketChatAssociationRecord(RocketChatAssociationModel.USER, user.id),
            new RocketChatAssociationRecord(RocketChatAssociationModel.MISC, 'supabird-user-config'),
        ];
        const settings = read.getEnvironmentReader().getSettings();
        const env: Env = {
            http,
            load: async () => {
                const rows = (await read.getPersistenceReader().readByAssociations(assoc)) as UserConfig[];
                return rows[0] || {};
            },
            save: async (cfg) => {
                await persis.updateByAssociations(assoc, cfg, true);
            },
            workspaceKey: ((await settings.getValueById('supabird_api_key')) || '').trim(),
            workspaceSet: ((await settings.getValueById('supabird_social_set')) || '').trim(),
            sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
        };
        let text: string;
        try {
            text = await run(context.getArguments(), env);
        } catch (e) {
            text = `SupaBird: something went wrong (${(e && (e as Error).message) || e}).`;
        }
        // Visible only to the person who ran the command.
        const appUser = await read.getUserReader().getAppUser();
        const msg = modify.getCreator().startMessage().setRoom(context.getRoom()).setText(text);
        if (appUser) {
            msg.setSender(appUser);
        }
        if (context.getThreadId()) {
            msg.setThreadId(context.getThreadId() as string);
        }
        await modify.getNotifier().notifyUser(user, msg.getMessage());
    }
}

export class SupaBirdApp extends App {
    constructor(info: IAppInfo, logger: ILogger, accessors: IAppAccessors) {
        super(info, logger, accessors);
    }

    protected async extendConfiguration(configuration: IConfigurationExtend): Promise<void> {
        await configuration.settings.provideSetting({
            id: 'supabird_api_key',
            type: SettingType.PASSWORD,
            packageValue: '',
            required: false,
            public: false,
            i18nLabel: 'SupaBird API key for the whole workspace (optional)',
            i18nDescription: 'A key that starts with sb_live_ (SupaBird, Profile, then API & apps). Everyone in the workspace posts to this one SupaBird account unless they run /supabird connect with their own key. Leave empty to let each person connect their own.',
        });
        await configuration.settings.provideSetting({
            id: 'supabird_social_set',
            type: SettingType.STRING,
            packageValue: '',
            required: false,
            public: false,
            i18nLabel: 'SupaBird social set (optional)',
            i18nDescription: 'Name or id of the social set to post to when the account has several. /supabird sets lists them.',
        });
        await configuration.slashCommands.provideSlashCommand(new SupaBirdCommand());
    }

}
