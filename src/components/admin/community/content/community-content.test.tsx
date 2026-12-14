/**
 * Aulas e Inspirações (aba "Conteúdos" do app).
 *
 * O QUE PRECISA FUNCIONAR: listar com custo, desbloqueios e instrutor; criar com o vídeo enviado pelas rotas de upload e só o
 * endereço guardado; editar; excluir com o aviso de que os pontos NÃO voltam.
 * O QUE NÃO PODE ACONTECER: salvar sem o arquivo obrigatório; mandar Idempotency-Key (estas rotas não usam).
 */
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  adminGet: vi.fn(),
  adminGetEnvelope: vi.fn(),
  adminPostPlain: vi.fn(),
  adminPatchPlain: vi.fn(),
  adminDelete: vi.fn(),
  uploadVideo: vi.fn(),
  uploadImage: vi.fn(),
}));

vi.mock("@/lib/admin/admin-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/admin/admin-client")>()),
  adminGet: mocks.adminGet,
  adminGetEnvelope: mocks.adminGetEnvelope,
  adminPostPlain: mocks.adminPostPlain,
  adminPatchPlain: mocks.adminPatchPlain,
  adminDelete: mocks.adminDelete,
}));
const poster = vi.hoisted(() => ({ make: vi.fn() }));
vi.mock("@/lib/admin/video-poster", () => ({ videoPosterFile: poster.make }));
const posts = vi.hoisted(() => ({ list: vi.fn() }));
vi.mock("@/shared/services/community-posts", () => ({ listCommunityPosts: posts.list, deleteCommunityPost: vi.fn() }));
vi.mock("@/shared/services/groups", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/shared/services/groups")>()),
  uploadCommunityVideo: mocks.uploadVideo,
  uploadCommunityImage: mocks.uploadImage,
}));

import type { CommunityInspiration, CommunityLesson } from "@/shared/community-content.types";

import { renderRoutes } from "../../users/admin-users-test-utils";
import { CommunityInspirations } from "./inspirations-tab";
import { CommunityLessons } from "./lessons-tab";
import { formatDuration, parseDuration } from "./content-format";

const LESSON: CommunityLesson = {
  id: "l1",
  title: "Como gravar um bom UGC",
  description: null,
  thumbnail_url: "https://cdn.test/capa.jpg",
  video_url: "https://cdn.test/aula.mp4",
  points_cost: 300,
  duration_seconds: 205,
  category: "Vídeo",
  instructor_id: 42,
  unlocks_count: 17,
  created_at: "2026-11-10T12:00:00.000Z",
};
const INSPIRATION: CommunityInspiration = { id: "i1", title: "Reel de verão", image_url: "https://cdn.test/p.jpg", video_url: "https://cdn.test/r.mp4", author_id: null, source: "Marca X" };

const AUDIENCIA = {
  plays_count: 340,
  viewers_count: 180,
  retention: { started: 180, reached_25: 150, reached_50: 96, reached_75: 60, reached_95: 31, average_percent: 54 },
};
const MEDINDO = { measuring_since: "2026-12-01" };
/** A aula livre nunca grava desbloqueio: o campo vem AUSENTE, e ausente quer dizer "não se aplica". */
const AULA_LIVRE: CommunityLesson = { ...LESSON, id: "l9", title: "Aula livre", points_cost: 0, unlocks_count: undefined };

function lessons() {
  return renderRoutes([{ path: "/", component: CommunityLessons }], "/");
}
function inspirations() {
  return renderRoutes([{ path: "/", component: CommunityInspirations }], "/");
}

beforeEach(() => {
  posts.list.mockReset();
  Object.values(mocks).forEach((m) => m.mockReset());
  // As duas listas guardam o `meta` do envelope (é de lá que sai `measuring_since`); a ficha do instrutor
  // continua vindo pelo `adminGet` simples.
  mocks.adminGet.mockImplementation(async (path: string) => {
    if (path === "/admin/users/42") return { id: 42, name: "Marina Alves" };
    return undefined;
  });
  mocks.adminGetEnvelope.mockImplementation(async (path: string) =>
    path.includes("inspirations") ? { data: [INSPIRATION], meta: undefined } : { data: [LESSON], meta: undefined },
  );
});
afterEach(() => cleanup());

describe("formato de duração", () => {
  it("lê mm:ss e segundos soltos; recusa o que não é tempo", () => {
    expect(parseDuration("3:25")).toBe(205);
    expect(parseDuration("205")).toBe(205);
    expect(parseDuration("")).toBeNull();
    expect(parseDuration("3:75")).toBeUndefined();
    expect(parseDuration("abc")).toBeUndefined();
    expect(formatDuration(205)).toBe("3:25");
  });
});

describe("Aulas", () => {
  it("lista com custo, quantas pessoas desbloquearam e o instrutor", async () => {
    await lessons();
    await screen.findByText("Como gravar um bom UGC");
    const table = screen.getByRole("list", { name: "Aulas" });
    expect(within(table).getByText("Como gravar um bom UGC")).toBeInTheDocument();
    expect(within(table).getByText("300 pts")).toBeInTheDocument();
    expect(within(table).getByText("17")).toBeInTheDocument();
    // o instrutor aparece pelo nome da conta, não pelo número
    expect(await within(table).findByText("Marina Alves")).toBeInTheDocument();
    expect(within(table).queryByText("Usuário 42")).not.toBeInTheDocument();
    expect(mocks.adminGetEnvelope.mock.calls[0][0]).toBe("/admin/community/lessons");
  });

  it("sem aula: diz que o app esconde a fileira", async () => {
    mocks.adminGetEnvelope.mockResolvedValue({ data: [], meta: undefined });
    await lessons();
    expect(await screen.findByText("Nenhuma aula cadastrada")).toBeInTheDocument();
  });

  it("cria a aula: o vídeo sobe pela rota de upload e só o endereço vai no corpo", async () => {
    const user = userEvent.setup();
    mocks.uploadVideo.mockResolvedValue({ url: "https://cdn.test/novo.mp4" });
    mocks.adminPostPlain.mockResolvedValue({ ...LESSON, id: "l2" });
    await lessons();
    await user.click(await screen.findByRole("button", { name: "Nova aula" }));
    const dialog = await screen.findByRole("dialog", { name: "Nova aula" });

    // sem o vídeo não salva
    await user.type(within(dialog).getByLabelText("Título"), "Aula nova");
    await user.click(within(dialog).getByRole("button", { name: "Salvar" }));
    expect(mocks.adminPostPlain).not.toHaveBeenCalled();
    expect(within(dialog).getByText("Envie o vídeo da aula para continuar.")).toBeInTheDocument();

    const file = new File(["x"], "aula.mp4", { type: "video/mp4" });
    await user.upload(dialog.querySelector<HTMLInputElement>('input[type="file"][accept^="video"]')!, file);
    await waitFor(() => expect(mocks.uploadVideo).toHaveBeenCalledWith(file));
    await user.clear(within(dialog).getByLabelText("Custo em pontos"));
    await user.type(within(dialog).getByLabelText("Custo em pontos"), "150");
    await user.type(within(dialog).getByLabelText(/Duração/), "1:30");
    await user.click(within(dialog).getByRole("button", { name: "Salvar" }));

    await waitFor(() => expect(mocks.adminPostPlain).toHaveBeenCalledTimes(1));
    expect(mocks.adminPostPlain).toHaveBeenCalledWith("/admin/community/lessons", {
      title: "Aula nova",
      video_url: "https://cdn.test/novo.mp4",
      thumbnail_url: null,
      description: null,
      points_cost: 150,
      duration_seconds: 90,
      category: null,
      instructor_id: null,
    });
  });

  it("excluir avisa que os pontos já cobrados não voltam", async () => {
    const user = userEvent.setup();
    mocks.adminDelete.mockResolvedValue(undefined);
    await lessons();
    await user.click(await screen.findByRole("button", { name: "Ações de “Como gravar um bom UGC”" }));
    await user.click(await screen.findByRole("menuitem", { name: "Excluir" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText(/17 pessoas já desbloquearam e os pontos cobrados NÃO são devolvidos/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Excluir aula" }));
    await waitFor(() => expect(mocks.adminDelete).toHaveBeenCalledWith("/admin/community/lessons/l1"));
  });

  it("editar manda só PATCH, sem Idempotency-Key", async () => {
    const user = userEvent.setup();
    mocks.adminPatchPlain.mockResolvedValue(LESSON);
    await lessons();
    await user.click(await screen.findByRole("button", { name: "Ações de “Como gravar um bom UGC”" }));
    await user.click(await screen.findByRole("menuitem", { name: "Editar" }));
    const dialog = await screen.findByRole("dialog", { name: "Editar aula" });
    await user.clear(within(dialog).getByLabelText("Custo em pontos"));
    await user.type(within(dialog).getByLabelText("Custo em pontos"), "0");
    await user.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(mocks.adminPatchPlain).toHaveBeenCalledTimes(1));
    const [path, body] = mocks.adminPatchPlain.mock.calls[0];
    expect(path).toBe("/admin/community/lessons/l1");
    expect(body).toMatchObject({ points_cost: 0, video_url: "https://cdn.test/aula.mp4" });
    expect(mocks.adminPatchPlain.mock.calls[0]).toHaveLength(2);
  });
});

describe("Inspirações: escolher da comunidade", () => {
  it("a publicação escolhida preenche foto, vídeo e autor; só entram as que têm mídia", async () => {
    const user = userEvent.setup();
    posts.list.mockResolvedValue({
      items: [
        { id: "p1", content: "Só texto", image_url: null, video_url: null, video_thumbnail_url: null, author: { id: "u1", name: "Sem Mídia", avatar_url: null }, likes_count: 0, comments_count: 0, created_at: "2026-11-01T10:00:00Z", group: null },
        { id: "p2", content: "Meu look   do dia", image_url: null, video_url: "https://cdn.test/v.mp4", video_thumbnail_url: "https://cdn.test/poster.jpg", author: { id: "u7", name: "Marina", avatar_url: null }, likes_count: 3, comments_count: 1, created_at: "2026-11-02T10:00:00Z", group: null },
      ],
      meta: { next_cursor: null, has_more: false },
    });
    mocks.adminPostPlain.mockResolvedValue(INSPIRATION);
    await inspirations();
    await user.click(await screen.findByRole("button", { name: "Nova inspiração" }));
    const dialog = await screen.findByRole("dialog", { name: "Nova inspiração" });
    await user.click(within(dialog).getByRole("button", { name: /Escolher da comunidade/ }));

    const picker = await screen.findByRole("dialog", { name: "Escolher da comunidade" });
    expect(await within(picker).findByRole("button", { name: "Escolher a publicação de Marina" })).toBeInTheDocument();
    expect(within(picker).queryByText("Sem Mídia")).not.toBeInTheDocument();
    await user.click(within(picker).getByRole("button", { name: "Escolher a publicação de Marina" }));

    const form = await screen.findByRole("dialog", { name: "Nova inspiração" });
    expect(within(form).getByLabelText("Título")).toHaveValue("Meu look do dia");
    expect(within(form).getByLabelText(/Autor/)).toHaveValue("u7");
    await user.click(within(form).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(mocks.adminPostPlain).toHaveBeenCalledTimes(1));
    expect(mocks.adminPostPlain.mock.calls[0][1]).toMatchObject({ title: "Meu look do dia", image_url: "https://cdn.test/poster.jpg", video_url: "https://cdn.test/v.mp4", author_id: "u7" });
  });
});

describe("Inspirações", () => {
  it("o autor aparece pelo nome da conta, não pelo número — como na Aula", async () => {
    const comAutor: CommunityInspiration = { ...INSPIRATION, id: "i2", title: "Look do dia", author_id: 42 };
    mocks.adminGetEnvelope.mockImplementation(async (path: string) =>
      path.includes("inspirations") ? { data: [comAutor], meta: undefined } : { data: [LESSON], meta: undefined },
    );
    await inspirations();
    await screen.findByText("Look do dia");
    expect(await screen.findByText("Marina Alves")).toBeInTheDocument();
    expect(screen.queryByText("Usuário 42")).not.toBeInTheDocument();
  });

  it("sem autor, a coluna fica com o travessão: a inspiração é da marca, não de alguém", async () => {
    await inspirations();
    await screen.findByText("Reel de verão");
    // o INSPIRATION do arquivo tem author_id null e marca "Marca X"
    expect(screen.getByText("Marca X")).toBeInTheDocument();
    expect(screen.queryByText(/^Usuário /)).toBeNull();
  });

  it("lista e cria com a foto (obrigatória) enviada pela rota de imagem", async () => {
    const user = userEvent.setup();
    mocks.uploadImage.mockResolvedValue({ url: "https://cdn.test/foto.jpg" });
    mocks.adminPostPlain.mockResolvedValue(INSPIRATION);
    await inspirations();
    expect(await screen.findByText("Reel de verão")).toBeInTheDocument();
    expect(screen.getByText("Marca X")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Nova inspiração" }));
    const dialog = await screen.findByRole("dialog", { name: "Nova inspiração" });
    await user.type(within(dialog).getByLabelText("Título"), "Nova");
    await user.click(within(dialog).getByRole("button", { name: "Salvar" }));
    expect(mocks.adminPostPlain).not.toHaveBeenCalled();

    await user.upload(dialog.querySelector<HTMLInputElement>('input[type="file"][accept^="image"]')!, new File(["x"], "f.jpg", { type: "image/jpeg" }));
    await waitFor(() => expect(mocks.uploadImage).toHaveBeenCalled());
    await user.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(mocks.adminPostPlain).toHaveBeenCalledTimes(1));
    expect(mocks.adminPostPlain).toHaveBeenCalledWith("/admin/community/inspirations", { title: "Nova", image_url: "https://cdn.test/foto.jpg", video_url: null, author_id: null, source: null });
  });

  it("só com o vídeo: a capa sai de um quadro dele e vai junto", async () => {
    const user = userEvent.setup();
    const frame = new File(["j"], "capa.jpg", { type: "image/jpeg" });
    poster.make.mockResolvedValue(frame);
    mocks.uploadVideo.mockResolvedValue({ url: "https://cdn.test/reel.mp4" });
    mocks.uploadImage.mockResolvedValue({ url: "https://cdn.test/capa.jpg" });
    mocks.adminPostPlain.mockResolvedValue(INSPIRATION);
    await inspirations();
    await user.click(await screen.findByRole("button", { name: "Nova inspiração" }));
    const dialog = await screen.findByRole("dialog", { name: "Nova inspiração" });
    await user.type(within(dialog).getByLabelText("Título"), "Só reel");
    const video = new File(["v"], "r.mp4", { type: "video/mp4" });
    await user.upload(dialog.querySelector<HTMLInputElement>('input[type="file"][accept^="video"]')!, video);
    await waitFor(() => expect(mocks.uploadImage).toHaveBeenCalledWith(frame));
    expect(poster.make).toHaveBeenCalledWith(video);
    await user.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(mocks.adminPostPlain).toHaveBeenCalledTimes(1));
    expect(mocks.adminPostPlain.mock.calls[0][1]).toMatchObject({ image_url: "https://cdn.test/capa.jpg", video_url: "https://cdn.test/reel.mp4" });
  });

  it("não deu para tirar a capa: avisa e pede uma foto, sem salvar", async () => {
    const user = userEvent.setup();
    poster.make.mockResolvedValue(null);
    mocks.uploadVideo.mockResolvedValue({ url: "https://cdn.test/reel.mp4" });
    await inspirations();
    await user.click(await screen.findByRole("button", { name: "Nova inspiração" }));
    const dialog = await screen.findByRole("dialog", { name: "Nova inspiração" });
    await user.type(within(dialog).getByLabelText("Título"), "Só reel");
    await user.upload(dialog.querySelector<HTMLInputElement>('input[type="file"][accept^="video"]')!, new File(["v"], "r.mov", { type: "video/quicktime" }));
    expect(await within(dialog).findByText(/Não deu para tirar a capa/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Salvar" }));
    expect(mocks.adminPostPlain).not.toHaveBeenCalled();
  });
});

describe("Audiência", () => {
  it("mostra reproduções, espectadores e retenção média, com o dia em que a medição começou", async () => {
    mocks.adminGetEnvelope.mockResolvedValue({ data: [{ ...LESSON, audience: AUDIENCIA }], meta: MEDINDO });
    await lessons();
    await screen.findByText("Como gravar um bom UGC");
    expect(screen.getByText("340 reproduções · 180 espectadores · 54% de retenção média")).toBeInTheDocument();
    // UMA vez por tela, como os 4 carimbos do Admin: na descrição da seção. O "i" de cada cartão explica a
    // regra ("zero quer dizer nada medido"), mas não repete a data — numa grade de 12 aulas seriam 13 cópias.
    expect(screen.getAllByText(/Medindo desde 01\/12\/2026/)).toHaveLength(1);
  });

  it("audiência sem carimbo: mostra os números e não manda procurar uma data que não veio", async () => {
    // Os dois campos são independentes: pode chegar audiência antes de `measuring_since`.
    mocks.adminGetEnvelope.mockResolvedValue({ data: [{ ...LESSON, audience: AUDIENCIA }], meta: undefined });
    await lessons();
    await screen.findByText("Como gravar um bom UGC");
    expect(screen.getByText("340 reproduções · 180 espectadores · 54% de retenção média")).toBeInTheDocument();
    expect(screen.queryByText(/Medindo desde/)).not.toBeInTheDocument();
    // a explicação continua de pé sozinha, sem apontar para um carimbo ausente
    expect(screen.getByText(/zero quer dizer “nada medido”/)).toBeInTheDocument();
    expect(screen.queryByText(/no topo desta seção/)).not.toBeInTheDocument();
  });

  it("sem audiência não escreve número nenhum: zero diria que ninguém assistiu", async () => {
    await lessons();
    await screen.findByText("Como gravar um bom UGC");
    expect(screen.queryByText(/reproduções/)).not.toBeInTheDocument();
    expect(screen.queryByText(/espectadores/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Medindo desde/)).not.toBeInTheDocument();
  });

  it("ninguém começou: a retenção média some, em vez de virar 0%", async () => {
    const semComeco = { ...AUDIENCIA, plays_count: 0, viewers_count: 0, retention: { started: 0, reached_25: 0, reached_50: 0, reached_75: 0, reached_95: 0, average_percent: null } };
    mocks.adminGetEnvelope.mockResolvedValue({ data: [{ ...LESSON, audience: semComeco }], meta: MEDINDO });
    await lessons();
    await screen.findByText("Como gravar um bom UGC");
    expect(screen.getByText("0 reproduções · 0 espectadores")).toBeInTheDocument();
    expect(screen.queryByText(/retenção média/)).not.toBeInTheDocument();
  });

  it("aula livre: desbloqueios viram travessão, nunca zero", async () => {
    mocks.adminGetEnvelope.mockResolvedValue({ data: [AULA_LIVRE], meta: MEDINDO });
    await lessons();
    const cartao = await screen.findByRole("list", { name: "Aulas" });
    const desbloqueios = within(cartao).getByText("Desbloquearam").parentElement;
    expect(desbloqueios).toHaveTextContent("—");
    expect(desbloqueios).not.toHaveTextContent("0");
  });

  it("excluir aula livre não fala em pontos cobrados: ninguém pagou", async () => {
    const user = userEvent.setup();
    mocks.adminGetEnvelope.mockResolvedValue({ data: [AULA_LIVRE], meta: MEDINDO });
    await lessons();
    await user.click(await screen.findByRole("button", { name: "Ações de “Aula livre”" }));
    await user.click(await screen.findByRole("menuitem", { name: "Excluir" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText(/Ela é livre, então ninguém gastou pontos nela/)).toBeInTheDocument();
    expect(within(dialog).queryByText(/pontos cobrados NÃO são devolvidos/)).not.toBeInTheDocument();
  });

  it("Inspirações: as colunas de audiência só existem depois que a medição começa", async () => {
    await inspirations();
    await screen.findByText("Reel de verão");
    expect(screen.queryByRole("columnheader", { name: /Reproduções/ })).not.toBeInTheDocument();

    cleanup();
    mocks.adminGetEnvelope.mockResolvedValue({ data: [{ ...INSPIRATION, audience: { plays_count: 90, viewers_count: 70 } }], meta: MEDINDO });
    await inspirations();
    await screen.findByText("Reel de verão");
    expect(await screen.findByRole("columnheader", { name: /Reproduções/ })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /Espectadores/ })).toBeInTheDocument();
    expect(screen.getByText("90")).toBeInTheDocument();
    expect(screen.getByText("70")).toBeInTheDocument();
  });
});
