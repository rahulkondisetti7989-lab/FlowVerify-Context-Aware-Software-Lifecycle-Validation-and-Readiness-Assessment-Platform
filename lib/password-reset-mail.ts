import nodemailer, { type Transporter } from 'nodemailer'

const gmailAddress = 'flowverify6@gmail.com'

function createTransport() {
  const appPassword = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, '')
  if (!appPassword) throw new Error('GMAIL_APP_PASSWORD is not configured.')

  return nodemailer.createTransport({
    host: process.env.SMTP_HOST ?? 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT ?? '465'),
    secure: process.env.SMTP_SECURE === 'false' ? false : true,
    auth: {
      user: gmailAddress,
      pass: appPassword,
    },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  })

}

export async function verifyPasswordResetEmailService() {
  const transporter = createTransport()
  await transporter.verify()
  return transporter
}

export async function sendPasswordResetEmail(transporter: Transporter, to: string, resetUrl: string) {
  await transporter.sendMail({
    from: `FlowVerify <${gmailAddress}>`,
    to,
    subject: 'Reset your FlowVerify password',
    text: `A password reset was requested for your FlowVerify account. Use this one-time link within 30 minutes:\n\n${resetUrl}\n\nIf you did not request this, you can ignore this email.`,
    html: `<p>A password reset was requested for your FlowVerify account.</p><p><a href="${resetUrl}">Reset your password</a></p><p>This one-time link expires in 30 minutes. If you did not request this, you can ignore this email.</p>`,
  })
}
