import webpush from 'web-push';
import type { BallEvent, Scoreboard } from '../../shared/types.js';
import { formatOvers } from '../../shared/types.js';
import { config } from './config.js';
import type { Database } from './db/types.js';

/**
 * Bonus: Web Push notifications for wickets.
 * Uses env VAPID keys in production, or auto-generates ephemeral keys for local dev.
 */
export class PushNotificationService {
  public readonly publicKey: string;
  public readonly enabled = true;

  constructor(private readonly db: Database) {
    let pub = config.vapidPublicKey;
    let priv = config.vapidPrivateKey;
    if (!pub || !priv) {
      const generated = webpush.generateVAPIDKeys();
      pub = generated.publicKey;
      priv = generated.privateKey;
    }
    this.publicKey = pub;
    webpush.setVapidDetails(config.vapidSubject, pub, priv);
  }

  async notifyWicket(ball: BallEvent, scoreboard: Scoreboard): Promise<void> {
    if (!ball.isWicket) return;
    const subs = await this.db.listPushSubscriptions(ball.matchId);
    if (subs.length === 0) return;

    const payload = JSON.stringify({
      title: `WICKET! ${scoreboard.battingTeamCode} ${scoreboard.runs}/${scoreboard.wickets}`,
      body: `${ball.batter} ${ball.wicketType} by ${ball.bowler} (${formatOvers(ball.legalBallsTotal)} ov)`,
      tag: `wicket-${ball.matchId}-${ball.seq}`,
      url: `/?matchId=${ball.matchId}`,
    });

    await Promise.allSettled(
      subs.map(async (s) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: s.endpoint,
              keys: { p256dh: s.p256dh, auth: s.auth },
            },
            payload,
          );
        } catch (err) {
          const statusCode = (err as { statusCode?: number }).statusCode;
          if (statusCode === 404 || statusCode === 410) {
            await this.db.deletePushSubscription(s.endpoint);
          }
        }
      }),
    );
  }
}
