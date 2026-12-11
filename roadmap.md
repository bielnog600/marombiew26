# Roadmap

## Correção ao vivo — regras novas e pontos mais estáveis
- [x] Hack machine, supino vertical, agachamento sumô e sumô terra; gêmeos/isometria fora das regras erradas; Martelo alternando na rosca.
- [x] Pontos estabilizados (One Euro, visibilidade, calibração de segmentos, lado travado) e modelo completo com queda para o leve, na Correção ao vivo e no Contar com câmera.
- [ ] Conferir com pessoa e câmera de verdade: limites das 4 regras novas (principalmente sumô de frente), firmeza dos pontos e velocidade do modelo completo em iPhone — depende de um aparelho.
- [ ] Gravar as falas novas ("Joelho pra fora", "Costas no encosto", "Volta mais", "Volta um pouco mais", "Controla a volta", "Não trava o cotovelo", "Encaixa o quadril em cima") — depende do Fabiew; até lá ficam mudas.

## Editor de mídia — corte na faixa e IA que aprende
- [x] Faixa única (meio procura, alças cortam) com dica "arraste para cortar" e duração no título; conferido em iPhone 13 simulado.
- [x] Glossário visual, descrição visual, tabela de correções (só admin) com a REMADA CAVALINHO já gravada, últimas 40 no pedido; função implantada.
- [ ] Conferir com a foto real da máquina do cavalinho — nenhuma identificação real feita aqui; depende do Fabiew testar.

## Editor de mídia — grupo principal e corte destacado
- [x] Preenchimento automático/manual só com principal; pedido da IA atualizado e função implantada, secundários apenas nos detalhes.
- [x] Card destacado nos dois modos; faixa 72px, alças 20px, botões 44px, cores conferidas em iPhone 13 simulado com conta temporária, sem salvar exercício. Usar preencheu HACK MACHINE/QUADRÍCEPS com resposta simulada; 80 testes passaram e build OK. App não publicado; iPhone físico e nova identificação real por IA não testados.

## Vídeo da série para feedback do coach
- [x] Aluno: chave "Gravar série para o coach" na câmera, botão "Gravar para o coach" nos exercícios sem contagem, envio em segundo plano, selo "Coach pediu vídeo" e card "Feedback do coach".
- [x] Admin: aba Vídeos com contador, seção na ficha do aluno, tela de revisão, "Enviar feedback", "Pedir novo vídeo" e "Pedir vídeo" no editor de treino.
- [x] Dados: tabelas, pasta privada, regras de acesso conferidas com conta de aluno, limpeza dos arquivos 60 dias depois da revisão conferida.
- [ ] Conferir gravação e envio em iPhone e Android de verdade (formato, tamanho, tela bloqueada) — depende de um aparelho.
- [ ] Aviso ao aluno dentro do app: aguardando a resposta do Fabiew (hoje: push + card no exercício).

## Contar com câmera (treino do aluno)
- [x] Contagem ao vivo para remadas, puxadas, agachamentos e roscas, com alertas (rep curta, ficando lento, pausa), RIR estimado, voz e fim automático.
- [x] Telas Posicionar, Contando, Alerta e Série concluída; "Salvar série" pelo mesmo caminho do ✓ manual; medições em camera_metrics.
- [x] Testes da contagem com sinais simulados e do salvar; telas conferidas no navegador com movimento simulado.
- [ ] Conferir com câmera e pessoa de verdade em iPhone e Android (contagem, voz, luz, celular fraco) — depende de um aparelho.

## Compartilhar cardio e TABATA
- [x] "Compartilhar resultado" depois do Concluir cardio (imagem com tipo, tempo, protocolo, números que existirem, data e @marombiew).
- [x] Compartilhar depois em Meu Progresso: "Meus cardios" e "Meus TABATAs".
- [ ] Conferir o compartilhamento nativo num iPhone/Android de verdade — depende de um aparelho.

## Cardio e TABATA com o app minimizado
- [x] Tempo pelo relógio real (minimizar/bloquear/fechar não pausa; volta na fase certa; fim pelo relógio abre o Finalizar).
- [x] Faixa de bipes em segundo plano com interruptor "Bipes com o app minimizado" (padrão ligado), Media Session, vibração e tela ligada.
- [x] Testes automáticos (cardio, TABATA, faixa) e faixa tocando no Chromium.
- [ ] Conferir em iPhone (Safari e app instalado) e Android de verdade — depende de um aparelho; não dá para testar daqui.
- [ ] Notificação na troca de fase: não feita (o push atual é de lembretes por hora).

## Ajustes pequenos — descontos e retrospectiva
- [x] Descontos somente em percentual, sem euros ou tetos visíveis; cálculos internos preservados.
- [x] Prévia da retrospectiva na Minha Área para admin fora da janela; Níveis oculto quando todo o histórico é Bronze.
- [x] 13 testes passaram; conta temporária confirmou card/admin e abertura das histórias, card ausente para aluno em 07/12 e Meu nível sem euros/tetos; compilação OK.

## Reparação urgente da duração dos treinos
- [x] Duração pelo maior intervalo início→fim/atividade/série ou primeira→última série, limitada a 240 min no armazenamento; guardiões e fechamento preservam horários finais.
- [x] Recuperadas 831 sessões (743 aluno + 88 admin); 1.205 continuam curtas (1.172 com <3 séries, 33 com ≥3 mas <10 min). Henrique 30/11 e 02/12 completed. Origens antigas não têm backup anterior à 0060: manual só nos admin com evidência de finalização ou formato legado; demais auto.
- [x] 89 testes passaram; conta temporária autenticada confirmou lote manual/auto de 50 min, repetição idempotente e curto excluído, com leitura no Perfil; compilação OK.

## Dieta do aluno — resumos e totais atuais
- [x] Mesma fonte dos cards para comparação de receitas e diferença diária; comparação só em edição/pesagem com diferença >1 kcal.
- [x] Resumo pelos alimentos atuais, números arredondados e gramas inteiras nas novas edições.
- [x] 99 testes: quatro pontos, carregamento sem valores antigos e regressão lista/detalhe; card real em 390/1280 px com alimentos salvos da Carone, sem gravação. Login na conta dela indisponível; café salvo tem quatro itens (351 kcal, sem mamão), preservado.

## Receitas — detalhe igual à lista
- [x] Abrir itens ajustados com correções positivas/negativas por ingrediente, sem alterar lista ou ajuste automático.
- [x] Igualdade de gramas/macros/status, reabertura e edição: 71 testes; folha real em 390 px com dados do sábado lidos sem gravação, 62/62 cards Bate abrem Bate.

## Receitas — regra "bate" unificada
- [x] Detalhe importa as tolerâncias e folgas mínimas da lista; testes cobrem equivalência e limites (58 aprovados).
- [x] Diagnóstico da Bianca repetido com dados reais, confirmando 373/373.

## Receitas — base original e acompanhamento
- [x] Base original por fatia, escala uniforme, ajuste com proteína permitida e digitação decimal livre; lista/busca/ordem preservadas.
- [x] 35 testes passaram e compilação OK; RC382 real conferida em leitura (116 g), ajuste com whey 30 g bate as quatro faixas. Folha real isolada em 390/360 px validou digitação, envio e remoção, sem gravações ou erros; iPhone físico não testado.

## Receitas — quantidade no detalhe
- [x] Abrir todas as receitas; comparar apenas os nutrientes fora da faixa e ajustar porções/fatias/gramas sem mudar a lista inicial.
- [x] 38 testes passaram; compilação automática OK. Folha real em 390/360 px ajustou e enviou 200 g/400 kcal sem transbordamento nem erros, com dados isolados; sem gravação numa conta real nem teste em aparelho físico.

## Login e cadastro — visual premium sem rolagem no iPhone
- [x] Login no padrão visual do cadastro, sem abas, com olho da senha, recuperação por e-mail e redirecionamentos admin/aluno preservados.
- [x] Login, quatro etapas e confirmação com altura da viewport visível, safe-area e compactação para telas baixas; desktop mantém cartão centralizado.
- [x] 12 capturas em 375×667 e 390×844; documento/cartão/corpo sem rolagem em todas, toque em Criar conta conferido e etapas 2/3 completas. 2.543 testes aprovados, 3 ignorados, tipagem e compilação OK. Teclado físico do iPhone não testado.

## Substituir alimento — recomendações e famílias do iogurte
- [x] Categorias reais dos iogurtes conferidas em leitura; objetivo do perfil validado em teste isolado. Skyr/proteicos no cutting e hipertrofia; naturais na manutenção, incluindo kefir/coalhada.
- [x] Mesma família primeiro, compatíveis depois e outras opções recolhidas; deltas somente |ΔP| ≥4 g ou |Δkcal| ≥10%.
- [x] Conferido em 390×844 com componente real e dados isolados, sem gravações: alça a 8 px, X 44×44, seleção/rodapé e outras opções. Compilação OK; 2.530 testes passaram, 3 ignorados. Login real e iPhone físico não testados.

## Dieta do aluno — seletor de dias compacto
- [x] Remover selo repetido e manter Alto/Médio/Baixo dentro dos sete dias, com altura estável e indicadores separados.
- [x] Conferido em 390×844 e 360×844 com a tela real e dados isolados: sete dias sem cortes, 60 px de altura, ciclo curto e dia base vazio; 16 testes de regressão passaram e compilação automática OK. Nenhum dado de aluno alterado.

## Substituir alimento — folha compacta no iPhone
- [x] Linhas compactas para substitutos, combinações e “Melhor para você”, com seletor global proteína/calorias.
- [x] Excluir o alimento atual e duplicados equivalentes sem alterar cálculos, escolhas ou gravação.
- [x] Bottom sheet com cabeçalho/rodapé fixos, resumo da refeição sob seleção, X de 44 px, Cancelar e fechamento por arraste/fora.
- [x] Testes de exclusão, alternância e controles; 2.522 testes aprovados, build OK e medições em 390×844 (linhas 60 px, X 44 px, arraste/fora/Cancelar). Validação com componente real e dados de exemplo, sem conta real nem gravações.

## Melhor escolha por objetivo e família do alimento
- [x] Categoria editável em Alimentos, inferida automaticamente pelos nomes atuais, sem misturar famílias.
- [x] Motor compartilhado de “Melhor para você”: cutting/recomposição, bulking/performance e saúde/manutenção, com refeição pré/pós-treino.
- [x] Bloco com até 3 opções e dica de deltas no aluno/admin; lista atual de equivalência inalterada.
- [x] Mesma preferência no gerador de dieta e nas sugestões de variação, sem chamadas reais de IA.
- [x] Testes dos casos Massa/Drelli, bulking pós-treino, integral e famílias; suíte, tipagem e build.

## Troca inteligente de fonte de proteína
- [x] Motor determinístico: detectar proteína, opções mesma proteína/mesmas calorias, equivalência, ordenação, avisos e unidades.
- [x] Até 3 combinações calculadas, começando por ovo+claras, ovo+whey, atum/frango+ovo, iogurte proteico+whey e tofu+PTS.
- [x] Mesma experiência no aluno, admin e troca “no lugar de” do Pesar refeição/scanner; combos gravam todos os itens.
- [x] Testes dos casos pedidos, suíte completa, tipagem e build; nenhuma chamada de IA nem alteração retroativa em dietas.

## Repetições executadas — sem preencher pela meta
- [x] Aluno e Modo Treino admin começam com reps vazias; meta só no placeholder e carga pré-preenchida preservada.
- [x] Bloquear confirmação sem reps válidas; aceitar somente inteiro digitado em session_state/logs; tempo e mobilidade sem nova exigência.
- [x] Limpar faixas antigas ao retomar rascunhos em andamento, sem alterar dados históricos.
- [x] Cobrir aluno, admin individual/dupla/grupos/métodos com testes; 2.498 testes aprovados, typecheck e build OK.

## App do aluno offline — treino completo
- [x] Pré-baixar dados e telas do aluno após login/abertura online; indicar a atualização no Perfil.
- [x] Abrir sem rede com sessão e papel locais, sem loading infinito; shell e chunks pelo PWA publicado.
- [x] Iniciar, registrar séries e finalizar treino offline com IDs do aparelho e fila idempotente.
- [x] Sincronizar em ordem ao reconectar, com retry sem perda e estado visível.
- [x] E2E em build de produção: login online → offline/recarregar/nova aba → 3 séries/finalizar → reabrir → sincronizar e conferir banco sem duplicar.
- [ ] Validar num iPhone físico e após reiniciar o aparelho — requer dispositivo e versão publicada; o E2E fechou e reabriu páginas no Chromium.

## Vídeos, ao vivo e plano em tempo real
- [x] Vídeo do Cloudflare salvo e exibido sempre com autoplay, loop e muted (só acrescenta o que falta).
- [x] Ao vivo do admin: exercício e série atuais, última série (carga × reps), "Atualizado há X s"; relê ao reconectar, ao voltar e a cada 20 s.
- [x] Treino aberto do aluno recebe a edição do coach na hora, mantendo as séries feitas, com aviso; dieta e cardio também.
- [ ] Conferir com login real (admin a ver um aluno a treinar; aluno com treino aberto enquanto o coach salva) — sem acesso aos logins daqui.

## Desempenho — Dashboard e Consultoria
- [x] Regras de acesso do banco avaliadas uma vez por consulta (mesmas permissões).
- [x] Consultoria lê o histórico de séries numa chamada e guarda por 5 min.
- [x] Dashboard com tempo limite, repetição automática, esqueleto e blocos isolados.
- [x] Medir antes/depois e rever as outras consultas lentas.
- [x] Sininho de notificações do admin reaproveita a lista por 2 min ao trocar de tela.
- [ ] Regras de acesso dos arquivos (fotos, áudios, scans) ainda verificam "é admin" linha a linha — aguardando o usuário decidir.
- [ ] Publicar para o app publicado receber as mudanças do app (o banco já está corrigido).

## Ficha do aluno preenche o perfil
- [x] "Seus dados" na ficha (nascimento, altura, telefone PT/BR, raça, objetivo, peso só sem pesagem em 15 dias), pré-preenchido.
- [x] Envio atualiza perfil, telefone, restrições, lesões, observações e peso; validação no servidor; histórico na ficha.
- [x] Admin: selo "Atualizado pela ficha em dd/mm" e dados do perfil na lista de fichas.
- [x] Objetivo e raça em chips, mesma lista na ficha e no admin; objetivo salvo como "A, B, Outro: …".
- [ ] Enviar uma ficha real até ao fim — não enviei nenhuma para não alterar o perfil de um aluno.

## Banco de refeições — importar/exportar planilha
- [x] Exportar .xlsx (Refeições, Ingredientes, Alimentos usados) com kcal/macros calculados.
- [x] Correspondência automática dos alimentos na importação (liga existentes, cria novos, sinónimos BR/PT, pré-visualização só para conferir).
- [x] Importar .xlsx/.csv com pré-visualização (novas/atualizadas/sem mudança/erros), ligar ou criar alimentos não encontrados, nomes ligados guardados, desativar ausentes opcional; gravação tudo-ou-nada.
- [x] Teste com o banco real (93): exportar → alterar CM01 + nova JA17 com "Atum ao natural" → 1 nova, 1 atualizada, 92 sem mudança, sugestão "Atum em água".
- [ ] Conferir a tela no navegador com o login do admin — não consegui entrar como admin daqui.

## 3 opções por refeição + Banco de refeições
- [x] Banco com as 93 refeições (alimentos ligados pelo nome exato) e página "Banco de refeições" do admin (filtros, editar, ativar/desativar, nova).
- [x] "Gerar opções" no editor (e automático ao gerar a dieta), chips Opção 1|2|3, editar/substituir/remover/adicionar e "Trocar refeição"; publicação guarda as opções.
- [x] Aluno: selo "Opção N/3", "Escolhe a opção", "Como preparar", diálogo "Voltar para a Opção N?", Escanear no card de calorias, Protocolos escondido, mover/remover alimentos pesados; admin vê a opção escolhida.
- [ ] Conferir no celular com o login de um aluno (troca de opção e pesagem) — sem acesso ao login do aluno daqui.

## Custos de IA por uso
- [x] Registro de cada chamada de IA (Claude, OpenAI, IA do Lovable, ElevenLabs) com tokens/caracteres/imagens e custo pela tabela de preços editável.
- [x] Tela "Custos de IA" (períodos, aluno, por funcionalidade, médio por uso, top alunos, por aluno ativo/mês, gráfico diário, projeção, USD/EUR, calculadora de margem) e card na ficha do aluno.
- [ ] Conferir com uso real — nenhuma chamada real à IA feita aqui.

## Pesar refeição — card da refeição do dia
- [x] Concluir scan pergunta Substituir (padrão) / Adicionar / Revisar item por item, lembrando a última escolha (pesagem, Prato pronto e scanner por foto).
- [x] Todo item do card registrado é tocável: trocar alimento, gramas, Não comi/Comi sem pesar, apagar; "Editar pesagem" edita/apaga estimados e escaneados (inclusive apagar todos).
- [x] "Não comeu" do plano agrupados e recolhidos no fim do card; 12 testes novos.
- [ ] Conferir no celular com uma refeição real — sem acesso ao login do aluno no navegador daqui.

## Pesagens — previsto da refeição
- [x] Todos os modos gravam o previsto da refeição do dia (refeição esvaziada pelo aluno usa a da dieta publicada) e logs de 12/11 do Fabiew recalculados.

## Calibração — correções de 12/11
- [x] Lançar iogurte 150 → 161 g e pasta de amendoim 35 → 49 g (admin) e conferir as 3 correções na tela.

## Pesar refeição (Premium)
- [x] Permissão premium_scale (só admin), interruptor e selo na ficha, ativado para Fabiew Aires; "Testar Pesar refeição" no Dashboard.
- [x] Botão em cada refeição; câmera traseira com moldura, foto por item, IA (mesmo Claude do scanner) com foto anterior + atual, card editável, aviso de visor ilegível e de balança não zerada, resumo previsto × pesado e salvar.
- [x] "Refeições pesadas" na aba Dietas do aluno; 24 testes novos; fluxo conferido no navegador com câmera e respostas simuladas.
- [x] Escolha "Pesar alimentos da dieta" / "Escanear prato"; ícone de balança por alimento; modo só-peso com progresso, próximo alimento e mesmo resumo/salvar; escanear prato casa com o plano. 13 testes novos; fluxo conferido no navegador com respostas simuladas.
- [x] Salvar entra na refeição do dia (selos Pesado/Fora do plano, refeição marcada, calorias e próximas refeições pelo consumido); pesar de novo pergunta e substitui.
- [x] Concluir pergunta "Comi sem pesar"/"Não comi" para os não pesados; fora do plano pergunta se substituiu algo; admin mostra "Trocou X → Y" / "Extra".
- [x] Editar/apagar itens confirmados (chips, lista, resumo) com recálculo na hora; "Editar pesagem" na refeição salva substitui o registro do dia.
- [x] Foto automática: imagem parada + prato na moldura → 3-2-1, anel, flash e vibração; cancela ao mexer; conferida no navegador com câmera simulada (com e sem prato).
- [x] Refeição já pesada incremental: "Adicionar alimento" mescla com os salvos, balança num alimento atualiza só ele, "Refazer do zero" com confirmação.
- [x] "Prato pronto": uma foto, IA identifica e estima as gramas (soma = peso da balança, pergunta da tara do prato), revisão com selo Estimado, salva com origem 'estimado' mesclando; card e admin mostram "Estimado".
- [ ] Testar com balança e foto reais no celular — nenhuma chamada real à IA foi feita.

## Calibração das estimativas (Prato pronto)
- [x] Correções gravadas contra a estimativa original (aluno, admin, balança), absurdas e alimento trocado ignorados.
- [x] Fator por aluno/alimento (2/3/5 amostras, 0,6–1,6, últimas 20), "Ajustado pelo seu histórico", redistribuição com peso lido, últimas 5 correções no pedido à IA, dica do visor.
- [x] Admin: ficha do aluno e Alimentos → Calibração (correções, fator, erro antes × depois), corrigir gramas, apagar correção, "Usar calibração". 14 testes novos.
- [ ] Conferir com fotos reais — nenhuma chamada real à IA foi feita.

## Scanner de alimentos por foto
- [x] Aba "Código de barras" | "Foto" com foto automática e botão manual; embalado: código na foto → base/já escaneado → Open Food Facts (até 3) → tabela da foto/"Tira uma foto da tabela nutricional".
- [x] In natura com peso médio por unidade (− / +, gramas, balança) e aba "Pesos por unidade" no admin; "Adicionar à refeição" com selo "Escaneado" e "Só consultar".
- [x] Embalado novo vai para Alimentos escaneados com origem e fotos; 13 testes novos + 1 na tela da dieta.
- [ ] Testar com produtos reais no celular — nenhuma chamada real à IA ou ao Open Food Facts foi feita.

## Correção ao vivo (Premium)
- [x] Coluna premium_camera (só admin altera), interruptor e sessões na ficha do aluno, filtro e selo na lista de alunos; ativado para Fabiew Aires.
- [x] Botão nos agachamentos do treino do aluno; tela cheia com câmera, esqueleto, contador, correções, voz e resumo salvo em camera_sessions.
- [x] Acesso "Testar Correção ao vivo" no Dashboard do admin.
- [ ] Testar com uma pessoa real no iPhone/Android — o navegador de teste só tem câmera simulada.

## Aba Treinos do aluno (admin) — layout
- [x] Periodização como faixa dentro do card (texto longo só expandido); selo e faixa pela mesma semana resolvida pela data de início.
- [x] Treino atual com selo ATUAL e borda; histórico recolhível com linhas compactas (Treinar/lixeira), expandindo o editor completo.
- [ ] Conferir na tela com conta real — sem conta de administrador liberada para o preview.

## Carga em bi-set/superset e variação; botão Variação no Modo Treino
- [x] Bi-set/superset: pré-preenchimento por exercício no Modo Treino (individual e dupla); aluno já preenchia (teste).
- [x] Variação: histórico próprio, sem carga alvo do original, vazio sem histórico, volta ao original; registro com o nome da variação.
- [x] Botão Variação no Modo Treino (individual, dupla e grupos); plano só muda com "Salvar no plano do aluno".

## Tela do aluno — sem linha de chips abaixo do exercício
- [x] Removidos o chip de resumo das séries/reps, o de RIR e o de descanso; "Série X de Y", botões Semana/Cargas/Ajuste/Execução, rótulos por série, cargas pré-preenchidas e timer de descanso mantidos. Editor do admin e Modo Treino intactos.
- [x] Teste novo na tela montada (falha se o chip voltar); suíte 1.583 passaram (falha antiga Anthropic/temperature); compilação OK.

## Carga pré-preenchida por série
- [x] Campo de carga já vem preenchido (aluno e Modo Treino admin, inclusive dois alunos): trabalho = sugestão ou última série de trabalho; prep 85%, aquec. 50%, rec. 85%; só campo vazio, sem registrar; 1ª de trabalho alterada recalcula as seguintes.
- [x] 10 testes novos; suíte 1.577 passaram (falha antiga Anthropic/temperature). Telas não conferidas com aluno real.

## Tipos de série — aquecimento, preparatória, trabalho
- [x] Banco aceita `preparatory`; plano/editor/aluno/Modo Treino com tipos, cores, atalho e carga sugerida por tipo; histórico/recordes/volume só trabalho (nulo = trabalho). Nenhum plano existente alterado.
- [x] 12 testes novos; suíte 1.566 passaram (falha antiga do teste Anthropic/temperature segue). Telas não conferidas com aluno real.

## Dieta do aluno — semana local
- [x] Carregar registros seg–dom, selecionar data real e gravar refeições/água no dia selecionado; preservar histórico e bloquear futuro.
- [x] Resumo/indicadores por meta prescrita ±50 kcal, calendário local e compatibilidade da Home/treinos semanais; resumo compartilhável usa a mesma semana.
- [x] 1.486 testes passaram, 3 ignorados; testes com TZ America/Sao_Paulo cobrem 22h local, passado, futuro, segunda-feira e guarda prescrita; compilação OK. Tela real conferida com dados sintéticos interceptados em desktop/celular, 2452/2452 e 3 L na quinta, gravação na quinta e sem overflow. Conta real indisponível (mint automático e --self falharam); nenhuma gravação real realizada.

## Modal de atividade — fechar no iPhone
- [x] Botão fechar próprio abaixo da safe area (top/right com max + env), toque de 44×44, fundo discreto, cabeçalho com reserva de 48px; X padrão do Dialog oculto só neste modal, Esc e clique fora mantidos, desktop inalterado.
- [x] Medido no navegador em 390×844 e 1280×1800: 44×44 dentro da tela, título sem sobreposição, um único botão visível e toque fechando o modal; com barra de status de 59px na mesma fórmula, o topo passa a 67px. Suíte completa: 1.461 passaram, 3 ignorados; compilação OK. Insets reais do iPhone não são reproduzíveis no Chromium local (medem 0) e o login de administrador não foi liberado, então a medição usou o componente real montado fora do Dashboard.

## Progressão — auditoria das sugestões de carga
- [x] Base na maior carga de trabalho da última sessão, decisões pela faixa, metas individuais em pirâmide, consistência ação/kg e retomada após 28 dias; layout e gravação preservados.
- [x] Teto definido pelo usuário: um degrau aprendido de até 25%; saltos maiores viram increase_reps sem alterar kg.
- [x] 37 testes da auditoria cobrem todos os casos informados; aluno/Modo Treino compartilham useSessionProgression, resumo/revisão chamam o mesmo motor, foco e orientação consomem a ação quantitativa corrigida. Suíte completa: 1.461 passaram, 3 ignorados; Consultoria autenticada renderizou 35 focos sem erros em leitura; nenhuma sessão real alterada.

## Dashboard — água em uma linha por aluno/dia
- [x] Chave diária estável, total preciso em ml, aumentos no topo com delta/horário e reduções sem reordenar; treino, refeições, layout e modal preservados.
- [x] 21 testes passaram, compilação OK; Dashboard autenticado e modal de água conferidos com dados reais somente em leitura. Eventos de aumento/redução exercitados no teste de integração, sem alterar água real.

## Execução — nome da variação no estado ao vivo
- [x] Identidade efetiva no sessionMeta e troca/retorno salvos imediatamente, preservando slots/séries e rollback da preferência; layout e progressão intactos.
- [x] Tela renderizada em teste: HACK MACHINE → AGACHAMENTO LIVRE → original, falha da preferência, logs de resolução e associação/histórico admin; 1.414 testes passaram na suíte completa (3 ignorados), depois 49 testes relevantes passaram incluindo o rollback adicional; compilação OK. Sem alterar a sessão real do aluno; atualização realtime em treino real não foi exercitada.

## Dashboard ao vivo — finalização e água em ml
- [x] Publicação realtime idempotente e coluna nullable water_ml aplicadas; séries anteriores preservadas enquanto logs chegam, com novas leituras em 2 s e 5 s e limpeza de timers.
- [x] Água exata no upsert existente, copos/metas preservados e ml lido no modal; 1.413 testes passaram (3 ignorados), compilação OK; Dashboard autenticado conferido com Thalita (9/9, 25/25 e água legada 1 L). Corrida de finalização e frações em ml verificadas em testes; nenhuma sessão real foi finalizada ou água real alterada.

## Dashboard admin — variações no resumo
- [x] Associar logs aos nomes originais/variações, manter posição planejada, contagens únicas e histórico do nome executado; outros resumos não compartilham esta montagem.
- [x] 19 testes passaram; resumo real da Thalita aberto pelo feed com sessão admin autenticada, 9/9 exercícios e 25/25 séries, quatro indicações de variação verificadas em desktop 1117×679 e celular 390×844; compilação OK. Vídeo exibiu erro do provedor, fora deste escopo.

## Consultoria — páginas em paralelo
- [x] Contar registros e ler páginas com até seis requisições simultâneas, preservando filtros/ordem e fallback sequencial em logs, planos e sessões.
- [x] 92 testes passaram: 22 páginas, limite de seis, respostas invertidas, fallback, planos/sessões e regras existentes; compilação OK, cálculos/janelas/layout intactos.

## Consultoria — carregamento dos contadores
- [x] Mostrar skeleton nos contadores/listas de progressão e inatividade durante suas buscas, incluindo atualização.
- [x] Compartilhar dados brutos entre resumo e progressão, selecionar só campos usados e preservar cálculos separados; logs, planos e sessões paginados, histórico de 180 dias mantido para referências antigas.
- [x] 84 testes passaram e compilação OK; busca atrasada conferida isoladamente em desktop/celular, ambos os contadores com skeleton e lista sem vazio prematuro.
- [ ] Medir tempo da lista com dados reais — bloqueado: sessão admin autorizada indisponível; acesso automático não encontrou conta solicitante.

## Progressão determinística — cargas e RIR
- [x] Aprender degraus recentes por aluno/exercício e comparar últimas sessões em qualquer plano/dia; consultas em lote paginadas.
- [x] Avaliar metas por série, reconhecimento e partes de métodos; preservar deload e usar esforço auxiliar.
- [x] Registrar RIR opcional na última série de trabalho no aluno/admin (incluindo dupla); atualizar sugestões sem alterar timers/conclusão.
- [x] Testar casos Suzane Flexora/Búlgaro e compatibilidade; suíte completa e compilação OK; controles compartilhados conferidos isoladamente em desktop/celular sem overflow, seleção/remoção de RIR e sugestão 22 kg.
- [ ] Conferir gravação/retomada autenticadas de progressão — bloqueado: sessão admin autorizada indisponível; nenhuma gravação real realizada.

## Dashboard admin — correções do modal de atividade
- [x] Corrigir pintura/altura com altura definida e min-h-0; corpo visível de 495px em 1117×679 e 744px no celular, navegação conferida no navegador com dados reais interceptados.
- [x] Histórico por exercício em qualquer dia/plano, progressão, PR e alertas por série; 36 testes passaram e compilação OK. Suzane: Flexora +10 kg/+20%, Búlgaro +2 reps; Agachamento possui histórico real de 15/06 (não primeira vez).
- [x] Conter largura do carrossel, mídia e estatísticas no desktop/celular.
- [x] Separar séries realizadas de metas e ajustar séries/tempo.
- [x] Resolver refeições por dia, overrides e metas publicadas; preservar água e gravação.
- [x] 18 testes passaram; modal isolado conferido com registros reais em 390×844 e 1280×1800, sem overflow (388/388 e 670/670); Suzane 8/8, 19/20 e 8.295 kg, Carone 260/1608 kcal com diferenças.
- [ ] Conferir feed autenticado/realtime ao vivo — bloqueado: conta solicitante sem correspondência e aprovação de conta admin indisponível; Fabiew já encerrou a sessão.

## Anthropic oficial — treino, dieta, cardio e scanner
- [x] Inventário apresentado e plano aprovado; modelos oficiais conferidos, demais features listadas e Jarvis sem edição (herda agentes).
- [x] Scanner: Anthropic oficial, claude-haiku-5-5 e log Anthropic error; lookup intacto.
- [x] Treino/dieta/cardio/Tabata: helper compartilhado, claude-sonnet-5, prompts preservados, tools/JSON/SSE adaptados e limites existentes intactos; limites antes ausentes aprovados no plano.
- [x] 1.328 testes passaram, 3 preexistentes ignorados; compilação automática OK; nove funções implantadas sem chamada real ou gravação de dados de teste.
- [x] Chamadas reais autorizadas: Haiku reproduziu HTTP 200 com thinking-only/max_tokens (400 tokens); thinking disabled retornou texto/end_turn. Sonnet pelo helper retornou texto, tool JSON e JSON schema com HTTP 200, sem banco.
- [x] Thinking desabilitado no scanner/helper, diagnósticos de respostas vazias adicionados sem conteúdo de raciocínio, ferramentas preservadas; 1.331 testes passaram (3 ignorados), compilação OK e nove funções reimplantadas.

## Modo Treino admin — agrupar e editar métodos no modal
- [x] "Agrupar com…" no card sem grupo: par escolhido no modal vira A/B seguido, com ajuste do B para o número de séries do A preservando séries registradas.
- [x] "Editar grupo" no card do par: tipo, pausa A→B (0–10s), descanso do par, desagrupar e editor completo de A e B (modo de séries, método, reps, RIR, descanso, variação).
- [x] "Salvar no plano do aluno" grava método/grupo em ai_plans com validateGroups e erro em português; schema passa a aceitar parâmetros parciais de método (corrige o "Required; Required" também no editor do plano).
- [x] 1283 testes passaram, tipos limpos, build OK; tela do aluno intacta.
- [ ] Conferir agrupar/editar/salvar com sessão real no iPad — bloqueado: sessão de administrador indisponível neste contexto.

## Cluster e Rest-pause — registro por toque
- [x] Compartilhar controles rápidos, carga e pausa interna entre aluno e admin, sem alterar outros métodos ou dados.
- [x] Cobrir registro, correções e retomada com testes; compilação automática OK e fluxo visual conferido em celular/desktop com dados de teste.
- [ ] Conferir salvamento/retomada autenticados — bloqueado: não foi utilizada uma conta real nesta validação; persistência existente preservada.

## Pirâmide — editor de treino
- [x] Adicionar tipos crescente/decrescente com metas por série, preservando os métodos existentes.
- [x] Conferir round-trip JSON, resumo e registros por série; 63 testes passaram e compilação OK. Editor conferido em 390×844 com dados de teste, incluindo confirmação e reabertura.
- [ ] Validar salvamento e execução com conta real — bloqueado: sessão indisponível; a conta solicitante não tem cadastro correspondente para acesso automático.

## Descanso dentro da série — execução
- [x] Integrar descanso no card concluído no aluno e Modo Treino admin, preservando grupos e pausas internas.
- [x] Preservar retomada e destacar próxima série/Próximo, com indicador mínimo fora da área visível.
- [x] Executar testes (65 passaram), conferir compilação e validar controles em 390×844 com dados simulados.
- [ ] Validar execução e retomada com conta real — bloqueado: não há sessão disponível e a conta solicitante não possui cadastro correspondente.

## Métodos de treino — editor e aluno
- [x] Conferir conflitos de catálogo, histórico e componentes compartilhados antes de implementar.
- [x] Incluir Modo Treino admin com os mesmos componentes A/B, sub-registros, pausas automáticas e armazenamento do aluno, sem redesenhar treinos comuns.
- [x] Adicionar grupos Superset/Bi-set e métodos internos Drop set/Rest-pause/Cluster, preservando treinos comuns e geração IA.
- [x] Integrar persistência, progressão principal, tabela/PDF/WhatsApp e volume sem contar sub-registros como séries extras.
- [x] Executar testes de regras/compatibilidade (137 passaram); conferir controles compartilhados em 390×844 com dados sintéticos.
- [ ] Conferir edição → salvamento → execução → retomada com conta real — bloqueado: sessão do administrador indisponível, autorização de acesso não disponível neste contexto.

## Scan 3D — Avaliação IA
- [x] Autorização definida: qualquer administrador pode ver/importar/apagar; registrar importador e consentimento, sem mudar outras permissões.
- [x] Implementar importação, consentimento, viewer lazy, medidas/capturas e comparação somente no modal, armazenamento privado e função Avaliação IA.
- [x] Testar cálculos/limites e conferir viewer/capturas em desktop e 390×844 com malha sintética; políticas admin e bucket privado conferidos.
- [ ] Conferir importação, reabertura, exclusão e análise IA com scan real na sessão de administrador — bloqueado: sessão indisponível e nenhum scan real fornecido.

## Dieta admin — leitura por dia
- [x] Organizar dias em abas, condensar sete dias idênticos e preservar fallback e demais seções.
- [x] Testar a apresentação e conferir a compilação, sem alterar edição, aluno ou geração (20 testes passaram; exemplos reais conferidos no admin).

## Execução do aluno — tela do iPhone
- [x] Encostar rodapé na base e destacar histórico/sugestão/alvo no card.
- [x] Conferir 3 e 8 séries em 390×844 com safe-area inferior de 34px simulada e executar testes (1.171 passaram).
- [x] Ajustar altura visível e rolagem exclusiva da lista, com descrição limitada.
- [x] Mostrar histórico/sugestão e carga vazia com placeholder sem alterar salvamento.
- [x] Testar campos e conferir visualmente 3 e 8 séries em 390×844 (dados simulados, sem gravação real).

## WhatsApp — avisos de planos
- [x] Corrigir concordância e criar variações puras para planos genéricos.
- [x] Variar aberturas da dieta, preservando macros/ciclo, e evitar repetição por aluno/tipo.
- [x] Executar testes de mensagens e verificar compilação da aplicação (26 testes passaram).

## Dietas — macros confiáveis
Escopo atual: SOMENTE Fase 1 + Fase 2. Parar ao terminar e apresentar o relatório final.

- [ ] Fase 1: motor único de nutrição (`nutritionEngine`), resolução de alimento (resolved_by_id / resolved_by_name / unresolved / snapshot), snapshot versionado com brand/source opcionais, arredondamento centralizado
- [ ] Fase 1: `resolveDayTarget` devolvendo {kcal,p,c,g} + consumidores migrados
- [ ] Fase 2: `selectEnergyFormula` determinística (Cunningham por massa magra utilizável), fármacos sem efeito na energia
- [ ] Fase 2: configuração de macros g/kg ↔ gramas, base peso/massa magra, travas e macro de fechamento
- [ ] Testes de compatibilidade + relatório final (arquivos novos/alterados, testes, migrations = nenhuma, exemplo real recalculado)

Fora do escopo desta entrega (Fases 3-6): LOW/MEDIUM/HIGH, novo carb cycling, ajuste automático, contrato definitivo da IA, migração de `foods`, RPC de publicação, bloqueio de publicação.

## Modo Treino admin — vídeo, edição e altura da mídia
- [x] Vídeo por `safeVideoSrc` (HTML de iframe → URL apenas de Cloudflare Stream/YouTube/Vimeo) em todos os cards, com fallback para a foto; mesma regra na tela de revisão de exercícios.
- [x] Card com método (Drop set) com as mesmas ações do card normal: editar, séries/reps/RIR/descanso, método (inclusive voltar para "nenhum") e salvar; registro de sub-séries inalterado.
- [x] Prescrição sem "—": usa as linhas de séries do card (ou 3) quando o plano não traz a quantidade.
- [x] Moldura compartilhada com altura reduzida (21/9, máx. 180px no celular / 220px no iPad), vídeo centralizado e foto em `object-fit: cover`; tela de execução do aluno intacta.
- [x] 1264 testes passaram, tipos limpos, build OK.
- [ ] Conferir no iPad com a sessão do Manuel (84a08dd7) — bloqueado: abrir a sessão de administrador exige aprovação do usuário.

## Crash no login do admin (iPhone)
- [x] Reprodução com dados reais do banco (perfis, sessões, eventos, pacotes, planos): Dashboard renderiza sem erro.
- [x] ErrorBoundary registra mensagem do erro + rota no console e mostra "Detalhes técnicos" recolhível.
- [x] Resiliência: sessão de treino do admin sem alunos válidos é ignorada; banner global dentro do ErrorBoundary; parsing do plano da sessão com proteção; `safeVideoSrc` imune a valor não-texto.
- [x] 1266 testes passaram, tipos limpos, build OK.
- [x] Causa identificada em /meus-treinos: dia vazio iniciava a busca de mídia/grupos musculares no índice -1.
- [x] Proteger dias vazios/slots ausentes e pares incompletos sem renumerar índices da sessão; normalização JSON já filtra null/undefined.
- [x] Auditoria somente leitura: 168 planos, 123 com JSON, 572 dias; zero exercícios null/inválidos e zero grupos incompletos; dias vazios em Fabiew (07/09, sábado) e Wemerson (04/09, terça).
- [x] 1271 testes passaram na suíte completa e o teste adicional das abas ausentes passou; compilação automática OK.
- [ ] Conferir /meus-treinos autenticado no iPhone — bloqueado: acesso automático não encontra a conta solicitante e autorização de sessão explícita indisponível.

## Escritório de IA — office-gerar
- [x] Perguntas do wizard (Gerar Treino, Cardio IA) com valor atual e resumo do plano vigente; gerar com 422 para faltando/inválido; status; publicar sem duplicar; descartar. Rascunhos em office_plan_drafts.
- [x] Admin usa o mesmo código (prompt/pedido de treino, leitura do aluno, cardio, gravação); equivalência testada.
- [x] Dieta pelo escritório: mesmas perguntas do Agente de Dieta, rascunho em ai_plans is_draft=true e publicação pelo publish-diet-plan; equivalência testada.
- [x] `ajustar` (treino/dieta/cardio, por categoria e pedido livre) e `analisar` (treino, determinístico); resumo em markdown com tabelas e "O que mudou".
- [x] `ajustar` e `analisar` aceitam `id` de rascunho: o ajustar parte do rascunho e cria um novo; o analisar só lê esse rascunho. Mesmas travas de aluno/status/publicado.
- [ ] Teste real de ponta a ponta pelo escritório (perguntas → gerar/ajustar/analisar → publicar/descartar) — com o Fabiew; nenhuma chamada real de IA foi feita por mim.

## Escritório de IA — office-alunos (só leitura)
- [x] `cadastro` (profiles.created_at), `acesso` (students_profile.access_status) e `planos` (treino/dieta/cardio + data publicada mais recente) por aluno; só ai_plans publicados, rascunhos do escritório fora. Lógica pura em `office-alunos/planos.ts` com 8 testes; campos existentes intactos.
- [ ] Conferir a resposta real pelo escritório (a função exige a senha do escritório, que eu não tenho).

## Carga de trabalho única (sem casar séries por posição)
- [x] Todas as séries de Trabalho recebem a mesma carga; série leve antiga (≤80%) ignorada
- [x] Texto "Trabalho: … · Preparatória …" no card de sugestão (aluno e Modo Treino)
- [x] Referência sem sugestão = maior carga de trabalho (variação, bi-set/superset, admin)

## Descanso por tipo de série e registro do Modo Treino
- [x] Descanso automático pelo tipo da série confirmada (Aquecimento 60s, Preparatória 120s, Trabalho 180s, Reconhecimento 90s); sem tipos = pausa do plano; bi-set/superset inalterado; aluno + Modo Treino (individual e dupla); rótulo "Descanso · Tipo X"
- [x] Modo Treino admin: exercícios normais com o mesmo registro por série dos grupos (individual e dupla), mantendo Variação, Histórico, alvo, cronômetro, Observações e Salvar no plano
- [ ] Conferir na tela o novo registro do Modo Treino com um aluno real (não abri a sessão de treino do admin)

## Tradução de dieta/treino (celular em inglês)
- [x] Dieta e treinos aparecem na hora em português; tradução em segundo plano, limite de 15 s, pausa de 10 min após falha; lógica sempre no original
- [x] Espera em segundo plano de 120 s; pausa de 10 min só após erro (timeout não pausa)
- [x] Tradução guardada no servidor por plano/conteúdo; idioma do aparelho salvo no perfil ao abrir o app; publicar/editar dieta ou treino de aluno em inglês já dispara a tradução em segundo plano
- [x] Claude rápido (o mesmo do scanner) recebendo só os nomes exibidos (refeições, alimentos, dias)
- [ ] Ver a primeira tradução real chegar num celular em inglês — nenhuma chamada real à IA foi feita

## Pesar refeição — tela cheia e itens 2+
- [x] Tela por cima de tudo, menu inferior escondido, rodapé fixo (Próximo alimento / Concluir refeição / Tirar de novo), chips dos itens pesados e "Alimento N"
- [x] Foto anterior sempre a partir do 2º item; prompt "só o adicionado"; não pesados como candidatos; repetido rejeitado com chips; observação de tara só com suspeita
- [ ] Conferir no iPhone real com balança (testado só com câmera e IA simuladas)

## Voz da Correção ao vivo (ElevenLabs)
- [x] Tela do admin, falas automáticas do código, gerar/aprovar por fala, câmera toca as aprovadas com fallback.
- [x] Cadastrar ELEVENLABS_API_KEY.
- [x] Gerar e aprovar as falas reais (77 aprovadas no banco).
- [x] Voz gravada no iPhone: resume do áudio, segunda opção pelo <audio>, desbloqueio em todo toque, download por prioridade, logs [coach-voice] e selo de diagnóstico.
- [x] iPhone no silencioso: voz gravada toca pelo <audio> de mídia (Web Audio só de reserva); selo mostra "audio"/"webaudio".
- [x] Personalização: falas de Motivação, Falas com nome por aluno premium, momentos/frequência, chaves geral e por aluno.
- [x] Falas com nome desligadas por padrão (chave geral na tela de voz; câmera e servidor não usam; nada apagado).
- [x] Tela de voz em abas (Configuração, Números, Comandos, Correções por exercício, Motivação, Com nome), filtros, contador e gerar por aba, linha compacta com versões em popover, última aba lembrada.
- [ ] Gerar e aprovar as falas de motivação — depende do Fabiew na tela de voz (não gero áudio sem autorização).
- [ ] Ouvir a voz gravada num iPhone real — não há iPhone no ambiente de teste.

## TABATA — Ajuste Rápido, editor e gerador
- [x] Trocar o dia em "Edição" recarrega o dia certo e sai do Editar (confirma se houver alterações)
- [x] Trocar o exercício do round limpa a observação antiga
- [x] "Repetir padrão" no bloco (2/3/4 exercícios, A-B-C-D, mantém trabalho/descanso)
- [x] Gerador: ≥4 exercícios por bloco, só montagem rápida (sem barra/anilha/smith/máquina), sem repetir na semana, respeita o treino do dia
- [x] Card do plano na aba Cardio mostra exercícios de cada bloco
- [ ] Gerar um TABATA real com as regras novas — nenhuma chamada real à IA foi feita

## TABATA — aquecimento cronometrado e progressão
- [x] Bloco 0 — Aquecimento roda no Player (cronômetro, nome, próximo) e avança para o Bloco 1
- [x] Intensidade por bloco (Leve/Moderado/Forte/Máximo + RPE) no editor e no Player; gerador em Moderado → Forte → Máximo
- [x] Wizard: "Incluir bloco de aquecimento" e "Progressão de intensidade entre blocos" (ligados)
- [x] Ajuste Rápido edita o Bloco 0 como os outros blocos e a intensidade de cada bloco
- [x] Planos antigos: lista do aquecimento vira Bloco 0 no Player (1 min por exercício)
- [x] Aquecimento máximo 3 min, 25s/5s (20–30s / 5–10s), mobilidade/estabilidade/agachamento, avisos no editor e wizard
- [ ] Gerar um TABATA real com aquecimento e progressão — nenhuma chamada real à IA foi feita


## TABATA — Player novo + voz do Fabiew
- [x] Cores por fase e frases por intensidade (sem "vai com tudo" no aquecimento/moderado); intensidade em todos os blocos
- [x] Vídeo em cima limpo, painel com anel, nome, observação, bolinhas; selo fora do vídeo; botões fixos
- [x] Topo "BLOCO 1 · RODADA 3/8", barra por bloco, Total / Faltam; descanso mostra a próxima rodada
- [x] Foto por baixo do vídeo (sem tela preta) e vídeo do próximo carregando no descanso
- [x] Tela de transição entre blocos, overlay de pausa (pausa congela o tempo), resumo com RPE salvo em tabata_sessions
- [x] Aba "TABATA" na tela de voz com as 5 falas; Player toca as aprovadas e cai no bipe
- [ ] Gerar e aprovar as 5 falas do TABATA — precisa do admin logado na tela de voz (não consegui entrar como admin daqui)
- [ ] Testar no iPhone real com vídeo e voz

## TABATA — voz mais natural
- [x] Variações por momento, sorteio sem repetir, "3, 2, 1…" separado da largada (antigo "3, 2, 1… bora!" segue até aprovar as novas)
- [x] Frequência: contagem toda rodada; descanso ~1 a cada 2–3 (nunca nos de 5 s); "Respira" ~1 a cada 3 e sempre entre blocos; sem falas sobrepostas
- [x] Aba TABATA agrupada por momento com adicionar/remover variação; grupo sem aprovada = bipe
- [ ] Gerar e aprovar as 14 variações novas — depende do Fabiew na aba TABATA (não gero áudio sem autorização)


## TABATA — aquecimento 10s e pares direito/esquerdo
- [x] Editor: trabalho 10–30s, até 10 exercícios, botão para fazer o exercício em par direito/esquerdo
- [x] Gerador: padrão 10s/10s × 8; quadril, tornozelo e torácica sempre em par; bilaterais uma vez; função de geração aceita 10s
- [x] Player: 10s e itens repetidos rodam normalmente; lado em destaque na tela e no "A seguir"
- [ ] Gerar um TABATA real com o aquecimento novo — nenhuma chamada real à IA foi feita

## TABATA — pausa ao sair e retomada
- [x] Sair do app pausa e grava o ponto (aparelho + banco)
- [x] Voltar em até 15 s retoma sozinho com 3, 2, 1
- [x] Card "TABATA em andamento" (home e Player) com Continuar / Recomeçar / Descartar; "Tá preparado?" + 3, 2, 1 ao continuar
- [x] Aviso após 2 h, abandono após 24 h; tela ligada enquanto roda; tempo pausado fora do total; RPE na mesma sessão
- [ ] Testar no iPhone real (sair/voltar, bloquear tela, som depois do Continuar da home) — não consegui entrar como aluno no navegador daqui

## Cardio — HIIT exato, execução nova e Finalizar
- [x] Picos exatos do coach (esteira/bike) aplicados no agente e na tela: ciclos forte/recuperação entre aquecimento Z1 e desaceleração; resumo "8 × (2:00 a 6 km/h + 1:00 a 4 km/h) = 24 min"; Nº de ciclos até 40
- [x] Editor de etapas no Cardio IA (nome, tempo, tipo, intensidade, velocidade, inclinação, nível, notas) + "Repetir par forte/recuperação × N"
- [x] Execução em tela cheia no visual do TABATA: anel mm:ss, fase X de N, barra por fase, parâmetros grandes, Zona FC, "A seguir" nos últimos 10 s, 3-2-1 + voz, anterior/pausar/próximo, Finalizar sessão
- [x] Pausa ao sair, retomada em até 15 s, card "Cardio em andamento" (home e Player), tela ligada
- [x] Bike: Posição por etapa no editor, copiada no "Repetir par", no resumo e em destaque no player; em pé/alternado → picos em pé e resto sentado na geração
- [x] Tela Finalizar: duração editável, Como foi? (5 barras), estrelas, modalidade, distância, FC média, calorias estimadas, observação; salva e aparece na ficha (admin) e em Meu progresso
- [ ] Testar no iPhone real (sair/voltar, bloquear tela, som) — não consegui entrar como aluno no navegador daqui

## Cardio do aluno — escolher o cardio
- [x] Card "Cardio" na home (mesmo carrossel): N opções, chips por modalidade, ✓ verde na feita da semana; card "Cardio em andamento" mantido
- [x] Tela Cardio: Esta semana Seg→Dom, Teus cardios (mini barra, PICO/RECUP., feito/ainda não), Sugerido pré-selecionado, INICIAR <MODALIDADE>
- [x] Detalhe: barra grande, etapas agrupadas × N ciclos, Dica do Fabiew (campo novo no Editar etapas), INICIAR CARDIO → player
- [x] Qual sessão foi feita fica gravada (para "Feito terça" e "Sugerido"); admin Executar segue só pré-visualização
- [x] Card da home com foto no padrão do TABATA; INICIAR começa direto no Prepare-se (som liberado no toque); título curto no player; Recomeçar → detalhe
- [x] Cards com foto da home (Treino, Cardio, TABATA e "em andamento"): textos sempre visíveis durante toque/arraste; zoom só na foto
- [ ] Testar com o aluno real no iPhone — não consegui entrar como aluno daqui (conferi com dados de exemplo)

## Scanner único
- [x] Tela única "Escanear" com modos, código ao vivo, produto/alimento novo da IA, auto-adicionar, Nutri-Score por categoria, lista e admin.
- [ ] Testar no celular com produtos, balança e pratos reais — nenhuma chamada real à IA ou ao Open Food Facts foi feita.

## Dieta do aluno — Opção 1 | Opção 2 | Receitas
- [x] Cartões Opção 1, Opção 2 e Receitas ("N que batem"); a antiga Opção 3 vira uma das receitas
- [x] Folha de Receitas: meta da refeição, filtros (sem ovo, sem lactose, doce, salgado, prático, país), gramas ajustadas, selo "Bate com a refeição", detalhe com comparação e "Substituir … de hoje"
- [x] Opção 2 calculada no app para dietas sem opções salvas (sempre a mesma por plano/dia/refeição); funciona em todas as dietas publicadas sem regenerar
- [x] Conferido com as dietas reais da Gisele (sem opções) e do Fabiew (com opções), sem gravar nada
- [ ] Conferir no celular com o login real de uma aluna — não consigo entrar como aluno daqui

## Financeiro — Meta de depósitos
- [x] Tabelas de metas e depósitos (só o admin dono)
- [x] Configuração (nome, meta, ano/datas, "quanto consigo guardar por mês"), várias metas com seletor
- [x] Modal: totais, barra com esperado hoje, ritmo, sorteio, filtros, grade 10 colunas, fora da grade, últimos depósitos, gráfico por mês
- [x] Mudar a meta com antes/depois sem perder depósitos; card resumo no Financeiro
- [ ] Criar a primeira meta real com o login de admin — não consigo entrar como admin daqui (conferi com dados de exemplo)

## Cardio bike — faixa de cadência
- [x] Faixa (luz no ritmo, rpm, dica, barrinhas, mudo) só na bike com cadência, entre o card e os botões
- [x] Beep por volta + acento a cada 4, silêncio no bipe de troca e nos 3-2-1, pausa/retoma, troca de bloco muda o ritmo
- [x] Configuração (volta/perna, beep/clique/mudo) lembrada; iPhone toca no silencioso; reduced motion
- [ ] Ouvir no iPhone real com a chave no silencioso — daqui só conferi no navegador sem som

## Consultoria — abas e dados corrigidos
- [x] Remover Alertas/Fichas e carregar cada aba somente quando aberta; links antigos caem no Dashboard.
- [x] Alunos: Todos inclui suspensos; último acesso pelo perfil; sessões de 30d, aderência, risco e filtros Sem treino/Sem dieta corrigidos.
- [x] Dietas/Treinos/Dashboard: plano mais recente por aluno sem carga excessiva, ciclo pela data base do título e alunos sem plano visíveis.
- [x] Testes de regras, verificação visual e build.
- [ ] Conferir com login real do admin — validação visual usou sessão e dados simulados, sem gravações.

## Compartilhar treino — modelos de Sticker
- [x] Card e snapshot intactos; 14 modelos com tempo, X/Y exercícios e S T Q Q S S D usando os mesmos dados do Card.
- [x] Logo sem moldura/fundo extra e com sombra no preview e nos PNGs; miniaturas, tamanho P/M/G e fundo transparente/vidro.
- [x] Foto local, arraste, pinça 0,5–2,5, PNG transparente e story 1080×1920 conferidos no Chromium; 40 testes e build OK. Suíte: 2.587 aprovados; única falha é a verificação antiga do pacote officeCore, fora deste escopo. TABATA intacto.

## Receitas — Ajustar para bater (Bianca Brand)
- [x] Diagnóstico com dados reais (scripts/recipeAdjustDiagnostic.ts)
- [x] Tolerância mínima para metas pequenas, passo 0,25, complementos de toda a ficha, reduzir acompanhamentos
- [x] "Usar mesmo assim" com aviso do que ficou fora

## Contagem real de treinos
- [x] Regra única: ≥3 séries de trabalho e ≥10 minutos; encerramento e aviso de treino curto.
- [x] Reclassificação idempotente: 62 sessões passaram a contar, 1.012 completed sem critérios excluídas; séries preservadas. Fechamento diário às 03h UTC e no app.
- [x] Origem no admin; casos de Henrique testados. Conta temporária: saída curta não conta, 3 séries sem ✓ salvas e qualificadas, sessão parada fecha; conferido por UI e leitura do registro. Teste antigo de texto da dieta falha fora deste escopo.

## Retrospectiva 2026 — janela liberada para todos os alunos
- [x] RECAP_WINDOW inicia em 07/12/2026 (fim 15/01/2027); card segue abaixo do resumo do dia, com X e prévia do admin.
- [x] Card só com ≥1 treino válido no ano (regra nova em recapCardVisible); 9 testes passaram, conta temporária confirmou card com treinos e ausência sem treinos, compilação OK.

## Contar com câmera — sem toque
- [x] Início automático (corpo visível 2 s), fim salva sozinho uma vez, resumo com Corrigir, descanso e próxima série dentro da câmera, resumo do exercício e Próximo exercício.
- [x] Testes do fluxo (8) e do salvamento/correção; conferido no navegador com movimento simulado em 390×844.
- [ ] Teste com câmera e pessoa de verdade em iPhone/Android (voz sem toque no iPhone não verificada) — depende do Fabiew.
- [x] Carga − / + dentro da câmera (antes da série e no descanso) na mesma linha da lista; só voz gravada do Fabiew no contador e na Correção ao vivo, voz sintética removida (teste falha se voltar).
- [ ] Fabiew gerar e aprovar as 16 falas "Contar com câmera" na tela de voz (aba Comandos); até lá o contador usa as falas já gravadas ou fica mudo.

## Ginásio nos exercícios
- [x] Campo Ginásio no formulário (sugestões, último usado lembrado), selo e filtro na lista do admin; CRUCIFIXO INCLINADO ART. marcado como Mr. Big.
- [ ] Próximo passo (não pedido ainda): ligar o ginásio do aluno ao filtro de exercícios no app do aluno e na geração de treino — depende do Fabiew pedir.
