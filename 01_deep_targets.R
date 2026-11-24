# =============================================================================
# 01_deep_targets.R
# Deep-ball targets (20+ air yards), including DPIs, for 2026
# =============================================================================

library(nflreadr)
library(dplyr)
library(stringr)

# ---- Step 1: load play-by-play ----------------------------------------------
pbp <- load_pbp(2026)

dim(pbp)

# ---- Step 2: real throws, marked deep or not ---------------------------------
throws <- pbp |>
  filter(season_type == "REG",
         play_type == "pass",
         pass_attempt == 1,
         sack == 0,
         two_point_attempt == 0,
         !is.na(air_yards)) |>
  mutate(deep = air_yards >= 20)

nrow(throws)
throws |> count(deep)

# ---- Step 3: DPI plays (stored as no-plays, so pulled separately) ------------
dpi <- pbp |>
  filter(season_type == "REG",
         two_point_attempt == 0,
         penalty_type == "Defensive Pass Interference") |>
  filter(!str_detect(desc, regex("declined", ignore_case = TRUE)),
         !str_detect(desc, "TWO-POINT CONVERSION ATTEMPT")) |>
  mutate(
    receiver = str_match(
      desc,
      "pass .*? (?:to|intended for) (?:\\d+-)?([A-Z][A-Za-z]*\\.(?:St\\. )?[A-Z][A-Za-z'-]+)"
    )[, 2],
    depth = penalty_yards,
    deep  = depth >= 20
  )

nrow(dpi)
sum(is.na(dpi$receiver))
dpi |> count(deep)

# ---- Step 4: combine throws and DPIs into one targets table ------------------
throw_tgts <- throws |>
  transmute(week, game_id, play_id, posteam, defteam,
            receiver    = receiver_player_name,
            receiver_id = receiver_player_id,
            depth       = air_yards,
            deep,
            outcome = case_when(interception == 1  ~ "INT",
                                complete_pass == 1 ~ "Catch",
                                TRUE               ~ "Incomplete"),
            yards = yards_gained,
            td    = pass_touchdown == 1,
            epa, desc)

dpi_tgts <- dpi |>
  transmute(week, game_id, play_id, posteam, defteam,
            receiver,
            receiver_id = NA_character_,
            depth, deep,
            outcome = "DPI",
            yards   = penalty_yards,
            td      = FALSE,
            epa, desc)

targets <- bind_rows(throw_tgts, dpi_tgts)

nrow(targets)
targets |> filter(deep) |> count(outcome)



# ---- Step 5: match DPI receivers to player IDs --------------------------------
id_lookup <- throw_tgts |>
  filter(!is.na(receiver_id)) |>
  count(posteam, receiver, receiver_id) |>
  group_by(posteam, receiver) |>
  slice_max(n, n = 1, with_ties = FALSE) |>
  ungroup() |>
  select(posteam, receiver, id_from_lookup = receiver_id)

targets <- targets |>
  left_join(id_lookup, by = c("posteam", "receiver")) |>
  mutate(receiver_id = coalesce(receiver_id, id_from_lookup)) |>
  select(-id_from_lookup)

targets |>
  filter(outcome == "DPI") |>
  summarise(dpis = n(), with_id = sum(!is.na(receiver_id)))


# ---- Step 6: remove Hail Marys ------------------------------------------------
targets <- targets |>
  left_join(pbp |> select(game_id, play_id, half_seconds_remaining),
            by = c("game_id", "play_id")) |>
  mutate(hail_mary = depth >= 45 & half_seconds_remaining <= 15)

targets |>
  filter(hail_mary) |>
  select(week, posteam, receiver, depth, half_seconds_remaining, outcome)

targets <- targets |>
  filter(!coalesce(hail_mary, FALSE))

nrow(targets)
targets |> filter(deep) |> count(outcome)



# ---- Step 7: deep stats per receiver ------------------------------------------
receivers <- targets |>
  filter(!is.na(receiver_id)) |>
  arrange(week) |>
  group_by(receiver_id) |>
  summarise(
    receiver        = last(receiver),
    team            = last(posteam),
    targets         = n(),
    deep_targets    = sum(deep),
    deep_share      = deep_targets / targets,
    deep_throws     = sum(deep & outcome != "DPI"),
    deep_catches    = sum(deep & outcome == "Catch"),
    deep_catch_rate = deep_catches / deep_throws,
    dpi             = sum(deep & outcome == "DPI"),
    dpi_rate        = dpi / deep_targets,
    .groups = "drop") |>
  arrange(desc(deep_targets))

receivers |> head(15)
receivers |> filter(receiver == "J.Jefferson")


# ---- Step 8: add 1-on-1 (contested) flag from FTN charting --------------------
ftn <- load_ftn_charting(2026) |>
  transmute(game_id   = nflverse_game_id,
            play_id   = as.numeric(nflverse_play_id),
            contested = is_contested_ball) |>
  distinct(game_id, play_id, .keep_all = TRUE)

targets <- targets |>
  left_join(ftn, by = c("game_id", "play_id"))

nrow(targets)
targets |> filter(deep) |> count(contested)

# ---- Step 9: receiver info (position, games, yards, air yards, logo) ----------
positions <- load_rosters(2026) |>
  distinct(receiver_id = gsis_id, .keep_all = TRUE) |>
  select(receiver_id, position)

player_stats <- load_player_stats(2026) |>
  filter(season_type == "REG")

games <- player_stats |>
  distinct(player_id, week) |>
  count(receiver_id = player_id, name = "games")

rec_yards <- player_stats |>
  group_by(receiver_id = player_id) |>
  summarise(rec_yards = sum(receiving_yards, na.rm = TRUE), .groups = "drop")

air <- targets |>
  filter(!is.na(receiver_id), outcome != "DPI") |>
  group_by(receiver_id) |>
  summarise(air_yards           = sum(depth),
            completed_air_yards = sum(depth[outcome == "Catch"]),
            .groups = "drop")

epa_other <- targets |>
  filter(!deep, !is.na(receiver_id)) |>
  group_by(receiver_id) |>
  summarise(epa_other = mean(epa, na.rm = TRUE), .groups = "drop")

logos <- load_teams() |>
  select(team = team_abbr, logo = team_logo_espn)

receiver_info <- receivers |>
  select(receiver_id, receiver, team, targets) |>
  left_join(positions, by = "receiver_id") |>
  left_join(games,     by = "receiver_id") |>
  left_join(rec_yards, by = "receiver_id") |>
  left_join(air,       by = "receiver_id") |>
  left_join(epa_other, by = "receiver_id") |>
  left_join(logos,     by = "team")

nrow(receiver_info)
sum(is.na(receiver_info$logo))
receiver_info |>
  filter(receiver %in% c("J.Jefferson", "A.Mitchell", "G.Wilson")) |>
  select(receiver, team, games, rec_yards, air_yards, completed_air_yards, logo)

# ---- Step 10: export for the dashboard ----------------------------------------
library(jsonlite)

out_dir <- "dashboard/public/data"
dir.create(out_dir, showWarnings = FALSE, recursive = TRUE)

deep_targets <- targets |>
  filter(deep, !is.na(receiver_id)) |>
  select(receiver_id, week, team = posteam, opp = defteam,
         depth, outcome, yards, td, epa, contested, desc)

write_json(receiver_info, file.path(out_dir, "receivers.json"),    na = "null", digits = 4)
write_json(deep_targets,  file.path(out_dir, "deep_targets.json"), na = "null", digits = 4)
write_json(list(through_week = max(targets$week),
                updated      = format(Sys.time(), "%Y-%m-%d %H:%M"),
                deep_air     = 20),
           file.path(out_dir, "meta.json"), auto_unbox = TRUE)

nrow(deep_targets)
list.files(out_dir)



# ---- Step 11: download Next Gen Stats (independent check) --------------------
ngs <- load_nextgen_stats(seasons = 2026, stat_type = "receiving")

dim(ngs)
names(ngs)
ngs |> count(season_type, week)




# ---- Step 12: compare our receivers to Next Gen Stats ------------------------
ngs_season <- ngs |>
  filter(season_type == "REG", week == 0) |>
  select(receiver_id    = player_gsis_id,
         ngs_targets    = targets,
         ngs_receptions = receptions,
         ngs_adot       = avg_intended_air_yards)

ours <- targets |>
  filter(!is.na(receiver_id), outcome != "DPI") |>
  group_by(receiver_id) |>
  summarise(receiver       = last(receiver),
            our_targets    = n(),
            our_receptions = sum(outcome == "Catch"),
            our_adot       = mean(depth),
            .groups = "drop")

check <- ngs_season |>
  left_join(ours, by = "receiver_id") |>
  mutate(target_diff = our_targets - ngs_targets,
         rec_diff    = our_receptions - ngs_receptions,
         adot_diff   = our_adot - ngs_adot)

nrow(check)
sum(is.na(check$our_targets))
summary(check$target_diff)
summary(check$rec_diff)
summary(check$adot_diff)
cor(check$our_adot, check$ngs_adot, use = "complete.obs")

check |>
  arrange(desc(abs(target_diff))) |>
  select(receiver, our_targets, ngs_targets, our_receptions, ngs_receptions) |>
  head(10)