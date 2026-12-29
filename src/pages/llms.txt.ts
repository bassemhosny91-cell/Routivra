/** A short guide to the site for AI tools, served at /llms.txt. Its words come from the page content files. */
import type { APIRoute } from 'astro';
import { site } from '../config/site';
import { locales, withCompany } from '../i18n';

export const prerender = true;

const { home, services, managedServices, nocMonitoring, webEmail, itPartners, academy, student, about, contact } = locales.en;

export const GET: APIRoute = () => {
  const link = ({ title, description }: { title: string; description: string }, path: string) =>
    `- [${withCompany(title)}](${site.domain ?? ''}${path}): ${withCompany(description)}`;
  const lines = [
    `# ${site.companyName}`,
    '',
    `> ${withCompany(home.description)}`,
    '',
    withCompany(home.hero.text),
    '',
    '## Services',
    '',
    link(services, '/services'),
    link(managedServices, '/managed-services'),
    link(nocMonitoring, '/noc-monitoring'),
    link(webEmail, '/web-email'),
    link(itPartners, '/it-partners'),
    '',
    '## Training',
    '',
    link(academy, '/academy'),
    link(student.free, '/academy/free'),
    '',
    '## Company',
    '',
    link(about, '/about'),
    link(contact, '/contact'),
  ];
  return new Response(`${lines.join('\n')}\n`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
